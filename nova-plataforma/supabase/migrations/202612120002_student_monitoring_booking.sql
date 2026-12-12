-- Unified essay-credit balance with a per-student monitoria booking limit.
-- The monitoria ledger below is a usage/limit counter only; all spendable credits
-- remain in essay_credit_transactions.
begin;

alter table public.monitoring_availability_slots
  add column if not exists booked_by uuid references public.profiles(id) on delete set null;

drop policy if exists monitoring_slots_read_authenticated on public.monitoring_availability_slots;
create policy monitoring_slots_read_authenticated
on public.monitoring_availability_slots for select to authenticated
using (
  status = 'available'
  or public.is_admin()
  or created_by = (select auth.uid())
  or booked_by = (select auth.uid())
);

-- Admin defines the maximum number of monitoria bookings for each student.
-- The balance in essay_credit_transactions remains the only credit balance.
create function public.admin_set_monitoring_limit(
  target_student_id uuid,
  target_limit integer,
  adjustment_reason text,
  request_key text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_remaining bigint;
  booked_count bigint;
  desired_remaining bigint;
  delta integer;
  old_id uuid;
  old_student uuid;
  old_reason text;
  new_id uuid;
begin
  if not public.is_admin() then
    raise exception 'Apenas administradores podem definir o limite de monitorias.';
  end if;
  if target_limit < 0 or target_limit > 500 then
    raise exception 'O limite deve estar entre 0 e 500 monitorias.';
  end if;
  if nullif(btrim(adjustment_reason), '') is null
     or nullif(btrim(request_key), '') is null then
    raise exception 'Informe o motivo e a chave única da alteração.';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(request_key, 41));
  select id, student_id, description
    into old_id, old_student, old_reason
  from public.monitoring_credit_transactions
  where idempotency_key = request_key;
  if old_id is not null then
    if old_student <> target_student_id
       or old_reason not like btrim(adjustment_reason) || ' (limite definido: %' then
      raise exception 'A chave já foi utilizada para outra alteração.';
    end if;
    return old_id;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(target_student_id::text, 3));
  if not exists (
    select 1 from public.profiles
    where id = target_student_id and role = 'student'::public.app_role
  ) then
    raise exception 'Aluno não encontrado.';
  end if;

  select coalesce(sum(amount_delta), 0)
    into current_remaining
  from public.monitoring_credit_transactions
  where student_id = target_student_id;

  select coalesce(-sum(amount_delta), 0)
    into booked_count
  from public.monitoring_credit_transactions
  where student_id = target_student_id and transaction_type = 'booking';

  if target_limit < booked_count then
    raise exception 'O limite não pode ser menor que a quantidade de monitorias já agendadas (%).', booked_count;
  end if;

  desired_remaining := target_limit - booked_count;
  delta := desired_remaining - current_remaining;
  if delta = 0 then
    raise exception 'Esse aluno já possui esse limite máximo de monitorias.';
  end if;

  insert into public.monitoring_credit_transactions (
    student_id, amount_delta, transaction_type, description,
    idempotency_key, created_by
  ) values (
    target_student_id, delta, 'adjustment',
    btrim(adjustment_reason) || ' (limite máximo definido: ' || target_limit::text || ')',
    request_key, (select auth.uid())
  )
  returning id into new_id;

  return new_id;
end;
$$;

-- One unified credit is debited for either a correction or a monitoria.
-- Monitoria additionally consumes one unit of the student's booking limit.
create or replace function public.book_monitoring_slot(target_slot_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  slot_row public.monitoring_availability_slots%rowtype;
  total_balance bigint;
  remaining_limit bigint;
  transaction_id uuid;
begin
  if actor is null then
    raise exception 'Faça login para agendar a monitoria.';
  end if;
  if not exists (
    select 1 from public.profiles
    where id = actor and role = 'student'::public.app_role
  ) then
    raise exception 'Apenas alunos podem agendar monitorias.';
  end if;

  -- Same per-student lock used by essay submissions and admin credit adjustments.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text, 3));

  select * into slot_row
  from public.monitoring_availability_slots
  where id = target_slot_id
  for update;

  if not found then raise exception 'Esse horário não existe mais.'; end if;
  if slot_row.status <> 'available' then raise exception 'Esse horário já foi reservado.'; end if;
  if slot_row.starts_at <= now() then raise exception 'Não é possível reservar um horário passado.'; end if;

  select coalesce(sum(amount_delta), 0)
    into total_balance
  from public.essay_credit_transactions
  where student_id = actor;

  if total_balance < 1 then
    raise exception 'Você não possui créditos disponíveis para agendar uma monitoria.';
  end if;

  select coalesce(sum(amount_delta), 0)
    into remaining_limit
  from public.monitoring_credit_transactions
  where student_id = actor;

  if remaining_limit < 1 then
    raise exception 'Você atingiu o limite de monitorias definido para sua conta.';
  end if;

  update public.monitoring_availability_slots
  set status = 'booked', booked_by = actor
  where id = target_slot_id and status = 'available';
  if not found then
    raise exception 'Esse horário acabou de ser reservado por outra pessoa.';
  end if;

  insert into public.essay_credit_transactions (
    student_id, transaction_type, amount_delta, description, idempotency_key, created_by
  ) values (
    actor, 'debit'::public.credit_transaction_kind, -1,
    'Agendamento de monitoria em ' || to_char(slot_row.starts_at at time zone 'America/Recife', 'DD/MM/YYYY HH24:MI'),
    'monitoring-booking-credit:' || target_slot_id::text, actor
  ) returning id into transaction_id;

  insert into public.monitoring_credit_transactions (
    student_id, amount_delta, transaction_type, description, idempotency_key, created_by
  ) values (
    actor, -1, 'booking',
    'Uso do limite de monitoria em ' || to_char(slot_row.starts_at at time zone 'America/Recife', 'DD/MM/YYYY HH24:MI'),
    'monitoring-booking-limit:' || target_slot_id::text, actor
  );

  return transaction_id;
end;
$$;

-- Serialize admin credit changes with both correction submissions and bookings.
create or replace function public.admin_adjust_essay_credits(
  target_student_id uuid,
  credits_delta integer,
  adjustment_reason text,
  request_key text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  existing_transaction_id uuid;
  current_balance bigint;
  existing_student_id uuid;
  existing_delta integer;
  existing_reason text;
  new_transaction_id uuid;
begin
  if not public.is_admin() then
    raise exception 'Apenas administradores podem ajustar créditos.';
  end if;
  if credits_delta = 0 or abs(credits_delta) > 500 then
    raise exception 'Quantidade inválida de créditos.';
  end if;
  if nullif(btrim(adjustment_reason), '') is null
     or nullif(btrim(request_key), '') is null then
    raise exception 'Informe o motivo e a chave única do ajuste.';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(request_key, 1));
  select id, student_id, amount_delta, description
    into existing_transaction_id, existing_student_id, existing_delta, existing_reason
  from public.essay_credit_transactions
  where idempotency_key = request_key;
  if existing_transaction_id is not null then
    if existing_student_id <> target_student_id
       or existing_delta <> credits_delta
       or existing_reason <> btrim(adjustment_reason) then
      raise exception 'A chave de idempotência já foi usada para outro ajuste.';
    end if;
    return existing_transaction_id;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(target_student_id::text, 3));
  if not exists (
    select 1 from public.profiles
    where id = target_student_id and role = 'student'::public.app_role
  ) then
    raise exception 'Aluno não encontrado.';
  end if;

  select coalesce(sum(amount_delta), 0)
    into current_balance
  from public.essay_credit_transactions
  where student_id = target_student_id;

  if current_balance + credits_delta < 0 then
    raise exception 'O ajuste não pode deixar o saldo de créditos negativo.';
  end if;

  insert into public.essay_credit_transactions (
    student_id, transaction_type, amount_delta, description,
    idempotency_key, created_by
  ) values (
    target_student_id, 'adjustment'::public.credit_transaction_kind,
    credits_delta, btrim(adjustment_reason), request_key, (select auth.uid())
  ) returning id into new_transaction_id;

  return new_transaction_id;
end;
$$;

revoke all on function public.admin_set_monitoring_limit(uuid, integer, text, text) from public, anon;
grant execute on function public.admin_set_monitoring_limit(uuid, integer, text, text) to authenticated;
revoke all on function public.book_monitoring_slot(uuid) from public, anon;
grant execute on function public.book_monitoring_slot(uuid) to authenticated;
revoke all on function public.admin_adjust_essay_credits(uuid, integer, text, text) from public, anon;
grant execute on function public.admin_adjust_essay_credits(uuid, integer, text, text) to authenticated;

commit;
