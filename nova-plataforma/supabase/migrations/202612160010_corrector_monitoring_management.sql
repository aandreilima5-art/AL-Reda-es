-- Corrector-facing monitoria management: identify bookings, confirm availability,
-- cancel a booked session with automatic wallet/limit refunds, and retain history.
begin;

alter table public.monitoring_availability_slots
  add column if not exists corrector_confirmed_at timestamptz,
  add column if not exists cancelled_at timestamptz,
  add column if not exists cancellation_reason text;

alter table public.monitoring_availability_slots
  drop constraint if exists monitoring_availability_slots_status_check;
alter table public.monitoring_availability_slots
  add constraint monitoring_availability_slots_status_check
  check (status in ('available','booked','cancelled'));

create or replace function public.list_corrector_monitoring_slots(
  range_start timestamptz,
  range_end timestamptz
)
returns table (
  id uuid,
  starts_at timestamptz,
  ends_at timestamptz,
  status text,
  booked_by uuid,
  student_name text,
  corrector_confirmed_at timestamptz,
  cancelled_at timestamptz,
  cancellation_reason text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare actor uuid := (select auth.uid());
begin
  if actor is null or not exists (
    select 1 from public.profiles p
    join public.corrector_profiles cp on cp.profile_id = p.id
    where p.id = actor and p.role in ('corrector'::public.app_role,'mentor'::public.app_role)
      and cp.is_enabled = true
  ) then
    raise exception 'Apenas corretores habilitados podem consultar esta agenda.';
  end if;
  return query
  select s.id, s.starts_at, s.ends_at, s.status,
    s.booked_by,
    case when s.booked_by is null then null
      else coalesce(nullif(btrim(student.full_name),''),'Aluno sem nome cadastrado') end,
    s.corrector_confirmed_at, s.cancelled_at, s.cancellation_reason
  from public.monitoring_availability_slots s
  left join public.profiles student on student.id = s.booked_by
  where s.created_by = actor
    and s.starts_at >= range_start and s.starts_at < range_end
  order by s.starts_at;
end;
$$;

create or replace function public.confirm_monitoring_booking(target_slot_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare actor uuid := (select auth.uid());
begin
  if actor is null or not exists (
    select 1 from public.corrector_profiles cp
    join public.profiles p on p.id = cp.profile_id
    where cp.profile_id = actor and cp.is_enabled = true
      and p.role in ('corrector'::public.app_role,'mentor'::public.app_role)
  ) then raise exception 'Acesso restrito a corretores habilitados.'; end if;

  update public.monitoring_availability_slots
  set corrector_confirmed_at = now()
  where id = target_slot_id and created_by = actor
    and status = 'booked' and starts_at > now();
  if not found then raise exception 'Reserva não encontrada ou não pode mais ser confirmada.'; end if;

  insert into public.user_notifications(user_id,notification_type,title,body,href,in_app_visible)
  select s.booked_by,'monitoring_confirmed','Monitoria confirmada',
    'Seu monitor confirmou disponibilidade para a monitoria agendada.',
    '/student/monitoria',true
  from public.monitoring_availability_slots s
  where s.id = target_slot_id and s.booked_by is not null;
end;
$$;

create or replace function public.cancel_monitoring_booking(
  target_slot_id uuid,
  reason text default 'Cancelada pelo monitor'
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  slot_row public.monitoring_availability_slots%rowtype;
begin
  if actor is null or not exists (
    select 1 from public.corrector_profiles cp
    join public.profiles p on p.id = cp.profile_id
    where cp.profile_id = actor and cp.is_enabled = true
      and p.role in ('corrector'::public.app_role,'mentor'::public.app_role)
  ) then raise exception 'Acesso restrito a corretores habilitados.'; end if;

  select * into slot_row
  from public.monitoring_availability_slots
  where id = target_slot_id and created_by = actor
  for update;
  if not found or slot_row.status <> 'booked' or slot_row.booked_by is null then
    raise exception 'Não existe uma reserva ativa para cancelar.';
  end if;
  if slot_row.starts_at <= now() then
    raise exception 'Não é possível cancelar uma sessão que já começou.';
  end if;

  insert into public.monitoring_wallet_transactions(
    student_id, amount_delta, transaction_type, description, idempotency_key, created_by
  ) values (
    slot_row.booked_by, 1, 'refund',
    'Estorno de monitoria cancelada pelo monitor em ' ||
      to_char(slot_row.starts_at at time zone 'America/Recife','DD/MM/YYYY HH24:MI'),
    'monitoring-wallet-refund:' || slot_row.id::text, actor
  ) on conflict (idempotency_key) do nothing;

  insert into public.monitoring_credit_transactions(
    student_id, amount_delta, transaction_type, description, idempotency_key, created_by
  ) values (
    slot_row.booked_by, 1, 'refund',
    'Devolução do limite de monitoria após cancelamento em ' ||
      to_char(slot_row.starts_at at time zone 'America/Recife','DD/MM/YYYY HH24:MI'),
    'monitoring-booking-refund:' || slot_row.id::text, actor
  ) on conflict (idempotency_key) do nothing;

  update public.monitoring_availability_slots
  set status = 'cancelled',
      cancelled_at = now(),
      cancellation_reason = coalesce(nullif(btrim(reason),''),'Cancelada pelo monitor')
  where id = slot_row.id;

  insert into public.user_notifications(user_id,notification_type,title,body,href,in_app_visible)
  values (
    slot_row.booked_by,'monitoring_cancelled','Monitoria cancelada',
    'Seu monitor cancelou a sessão de ' ||
      to_char(slot_row.starts_at at time zone 'America/Recife','DD/MM/YYYY às HH24:MI') ||
      '. O crédito e o limite de monitoria foram devolvidos. Motivo: ' ||
      coalesce(nullif(btrim(reason),''),'Cancelada pelo monitor'),
    '/student/monitoria',true
  );
end;
$$;

-- Allow the owner to reopen a cancelled slot without changing another monitor's slot.
create or replace function public.corrector_set_monitoring_slot(
  slot_start timestamptz,
  make_available boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare slot_id uuid; actor uuid := (select auth.uid());
begin
  if actor is null or not exists (
    select 1 from public.profiles p
    join public.corrector_profiles cp on cp.profile_id = p.id
    where p.id = actor and p.role in ('corrector'::public.app_role,'mentor'::public.app_role)
      and cp.is_enabled = true
  ) then raise exception 'Apenas corretores habilitados podem alterar a agenda.'; end if;
  if slot_start is null or extract(minute from slot_start)::integer not in (0,30)
     or extract(second from slot_start) <> 0 then
    raise exception 'O horário deve começar em um bloco de 30 minutos.';
  end if;
  if slot_start <= now() then raise exception 'Só é possível liberar horários futuros.'; end if;

  if make_available then
    insert into public.monitoring_availability_slots(starts_at,ends_at,created_by)
    values(slot_start,slot_start + interval '30 minutes',actor)
    on conflict(starts_at) do update set
      status='available', booked_by=null, corrector_confirmed_at=null,
      cancelled_at=null, cancellation_reason=null
    where public.monitoring_availability_slots.created_by=actor
      and public.monitoring_availability_slots.status in ('available','cancelled')
    returning id into slot_id;
    if slot_id is null then raise exception 'Esse horário já está reservado ou pertence a outro monitor.'; end if;
  else
    delete from public.monitoring_availability_slots
    where starts_at=slot_start and status='available' and created_by=actor
    returning id into slot_id;
    if slot_id is null and exists (
      select 1 from public.monitoring_availability_slots
      where starts_at=slot_start and status='booked'
    ) then raise exception 'Esse horário já está reservado. Use a opção de cancelar a reserva.'; end if;
  end if;
  return slot_id;
end;
$$;

revoke all on function public.list_corrector_monitoring_slots(timestamptz,timestamptz) from public, anon;
revoke all on function public.confirm_monitoring_booking(uuid) from public, anon;
revoke all on function public.cancel_monitoring_booking(uuid,text) from public, anon;
grant execute on function public.list_corrector_monitoring_slots(timestamptz,timestamptz) to authenticated;
grant execute on function public.confirm_monitoring_booking(uuid) to authenticated;
grant execute on function public.cancel_monitoring_booking(uuid,text) to authenticated;
revoke all on function public.corrector_set_monitoring_slot(timestamptz,boolean) from public, anon;
grant execute on function public.corrector_set_monitoring_slot(timestamptz,boolean) to authenticated;

commit;
