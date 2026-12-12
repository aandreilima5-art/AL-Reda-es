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

create or replace function public.book_monitoring_slot(target_slot_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  slot_row public.monitoring_availability_slots%rowtype;
  balance bigint;
  transaction_id uuid;
begin
  if actor is null then raise exception 'Faça login para agendar a monitoria.'; end if;
  if not exists(select 1 from public.profiles where id = actor and role = 'student'::public.app_role) then
    raise exception 'Apenas alunos podem agendar monitorias.';
  end if;

  select * into slot_row
  from public.monitoring_availability_slots
  where id = target_slot_id
  for update;

  if not found then raise exception 'Esse horário não existe mais.'; end if;
  if slot_row.status <> 'available' then raise exception 'Esse horário já foi reservado.'; end if;
  if slot_row.starts_at <= now() then raise exception 'Não é possível reservar um horário passado.'; end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text, 31));
  select coalesce(sum(amount_delta),0) into balance
  from public.monitoring_credit_transactions where student_id = actor;
  if balance < 1 then raise exception 'Você não possui créditos de monitoria disponíveis.'; end if;

  update public.monitoring_availability_slots
  set status = 'booked', booked_by = actor
  where id = target_slot_id and status = 'available';
  if not found then raise exception 'Esse horário acabou de ser reservado por outra pessoa.'; end if;

  insert into public.monitoring_credit_transactions(
    student_id, amount_delta, transaction_type, description, idempotency_key, created_by
  ) values (
    actor, -1, 'booking',
    'Agendamento de monitoria em ' || to_char(slot_row.starts_at at time zone 'America/Recife', 'DD/MM/YYYY HH24:MI'),
    'monitoring-booking:' || target_slot_id::text, actor
  ) returning id into transaction_id;

  return transaction_id;
end;
$$;

revoke all on function public.book_monitoring_slot(uuid) from public, anon;
grant execute on function public.book_monitoring_slot(uuid) to authenticated;

commit;