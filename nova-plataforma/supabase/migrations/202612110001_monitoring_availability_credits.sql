-- Weekly monitoria availability and independent monitoria-credit ledger.
begin;

create table public.monitoring_availability_slots (
  id uuid primary key default gen_random_uuid(),
  starts_at timestamptz not null unique,
  ends_at timestamptz not null,
  status text not null default 'available' check (status in ('available','booked')),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  check (ends_at = starts_at + interval '30 minutes')
);
create index monitoring_slots_start_idx on public.monitoring_availability_slots(starts_at);

create table public.monitoring_credit_transactions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete restrict,
  amount_delta integer not null check (amount_delta <> 0),
  transaction_type text not null check (transaction_type in ('adjustment','booking','refund','expiration')),
  description text not null,
  idempotency_key text unique,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index monitoring_credit_transactions_student_idx
  on public.monitoring_credit_transactions(student_id, created_at desc);

create function public.reject_monitoring_credit_transaction_mutation()
returns trigger language plpgsql set search_path = ''
as $$ begin raise exception 'O extrato de créditos de monitoria é imutável.'; end; $$;
create trigger monitoring_credit_transactions_immutable
before update or delete on public.monitoring_credit_transactions
for each row execute function public.reject_monitoring_credit_transaction_mutation();

alter table public.monitoring_availability_slots enable row level security;
alter table public.monitoring_credit_transactions enable row level security;

create policy monitoring_slots_read_authenticated
on public.monitoring_availability_slots for select to authenticated
using (status = 'available' or public.is_admin());

create policy monitoring_slots_admin_insert
on public.monitoring_availability_slots for insert to authenticated
with check (public.is_admin());

create policy monitoring_slots_admin_update
on public.monitoring_availability_slots for update to authenticated
using (public.is_admin()) with check (public.is_admin());

create policy monitoring_slots_admin_delete
on public.monitoring_availability_slots for delete to authenticated
using (public.is_admin() and status = 'available');

create policy monitoring_credits_read_own_or_admin
on public.monitoring_credit_transactions for select to authenticated
using (student_id = (select auth.uid()) or public.is_admin());

create function public.admin_set_monitoring_slot(
  slot_start timestamptz,
  make_available boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare slot_id uuid;
begin
  if not public.is_admin() then raise exception 'Apenas administradores podem alterar a agenda.'; end if;
  if slot_start is null or extract(minute from slot_start)::integer not in (0,30)
     or extract(second from slot_start) <> 0 then
    raise exception 'O horário deve começar em um bloco de 30 minutos.';
  end if;
  if slot_start <= now() then raise exception 'Só é possível liberar horários futuros.'; end if;

  if make_available then
    insert into public.monitoring_availability_slots(starts_at, ends_at, created_by)
    values (slot_start, slot_start + interval '30 minutes', (select auth.uid()))
    on conflict (starts_at) do update set
      status = 'available',
      ends_at = excluded.ends_at
    where public.monitoring_availability_slots.status = 'available'
    returning id into slot_id;
    if slot_id is null then raise exception 'Esse horário já possui uma reserva.'; end if;
  else
    delete from public.monitoring_availability_slots
    where starts_at = slot_start and status = 'available'
    returning id into slot_id;
    if slot_id is null and exists (
      select 1 from public.monitoring_availability_slots
      where starts_at = slot_start and status = 'booked'
    ) then raise exception 'Esse horário já está reservado e não pode ser bloqueado.'; end if;
  end if;
  return slot_id;
end;
$$;

create function public.admin_adjust_monitoring_credits(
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
declare current_balance bigint; new_id uuid; old_id uuid; old_student uuid; old_delta integer; old_reason text;
begin
  if not public.is_admin() then raise exception 'Apenas administradores podem ajustar créditos.'; end if;
  if credits_delta = 0 or abs(credits_delta) > 500 then raise exception 'Quantidade inválida de créditos.'; end if;
  if nullif(btrim(adjustment_reason),'') is null or nullif(btrim(request_key),'') is null then
    raise exception 'Informe o motivo e a chave do ajuste.';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(request_key, 21));
  select id, student_id, amount_delta, description into old_id, old_student, old_delta, old_reason
  from public.monitoring_credit_transactions where idempotency_key = request_key;
  if old_id is not null then
    if old_student <> target_student_id or old_delta <> credits_delta or old_reason <> btrim(adjustment_reason) then
      raise exception 'Chave de ajuste já utilizada.';
    end if;
    return old_id;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(target_student_id::text, 22));
  if not exists(select 1 from public.profiles where id = target_student_id and role = 'student'::public.app_role) then
    raise exception 'Aluno não encontrado.';
  end if;
  select coalesce(sum(amount_delta),0) into current_balance
  from public.monitoring_credit_transactions where student_id = target_student_id;
  if current_balance + credits_delta < 0 then raise exception 'O saldo não pode ficar negativo.'; end if;
  insert into public.monitoring_credit_transactions(student_id,amount_delta,transaction_type,description,idempotency_key,created_by)
  values(target_student_id,credits_delta,'adjustment',btrim(adjustment_reason),request_key,(select auth.uid()))
  returning id into new_id;
  return new_id;
end;
$$;

revoke all on function public.admin_set_monitoring_slot(timestamptz,boolean) from public, anon;
grant execute on function public.admin_set_monitoring_slot(timestamptz,boolean) to authenticated;
revoke all on function public.admin_adjust_monitoring_credits(uuid,integer,text,text) from public, anon;
grant execute on function public.admin_adjust_monitoring_credits(uuid,integer,text,text) to authenticated;

commit;
