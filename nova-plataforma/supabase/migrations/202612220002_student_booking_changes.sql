begin;

-- Keep the old reservation for history and issue a fresh slot ID when it is
-- released. This avoids reusing the debit/refund idempotency keys.
alter table public.monitoring_availability_slots add column if not exists essay_pdf_path text;
alter table public.monitoring_availability_slots add column if not exists booking_token uuid;
alter table public.monitoring_availability_slots drop constraint if exists monitoring_availability_slots_starts_at_key;
create unique index if not exists monitoring_one_live_slot_per_time on public.monitoring_availability_slots(starts_at) where status<>'cancelled';

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('monitoring-essays','monitoring-essays',false,4194304,array['application/pdf'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
create or replace function public.can_read_monitoring_pdf(target_path text)
returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and (
  split_part(target_path,'/',1)=auth.uid()::text or public.is_admin() or
  exists(select 1 from public.monitoring_availability_slots s join public.corrector_profiles c on c.profile_id=s.created_by and c.is_enabled
    where s.essay_pdf_path=target_path and s.status='booked' and s.created_by=auth.uid())
 );
$$;
revoke all on function public.can_read_monitoring_pdf(text) from public,anon;
grant execute on function public.can_read_monitoring_pdf(text) to authenticated;
drop policy if exists monitoring_pdf_upload on storage.objects;
create policy monitoring_pdf_upload on storage.objects for insert to authenticated with check(bucket_id='monitoring-essays' and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists monitoring_pdf_read on storage.objects;
create policy monitoring_pdf_read on storage.objects for select to authenticated using(bucket_id='monitoring-essays' and public.can_read_monitoring_pdf(name));
create or replace function public.monitoring_pdf_is_unused(target_path text)
returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and split_part(target_path,'/',1)=auth.uid()::text and not exists(select 1 from public.monitoring_availability_slots s where s.essay_pdf_path=target_path);
$$;
revoke all on function public.monitoring_pdf_is_unused(text) from public,anon;
grant execute on function public.monitoring_pdf_is_unused(text) to authenticated;
drop policy if exists monitoring_pdf_delete_unused on storage.objects;
create policy monitoring_pdf_delete_unused on storage.objects for delete to authenticated using(bucket_id='monitoring-essays' and public.monitoring_pdf_is_unused(name));

-- Update both existing slot-opening RPCs to use the new partial uniqueness.
create or replace function public.admin_set_monitoring_slot(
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
    on conflict (starts_at) where status<>'cancelled' do update set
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
    on conflict(starts_at) where status<>'cancelled' do update set
      status='available', booked_by=null, corrector_confirmed_at=null,
      cancelled_at=null, cancellation_reason=null
    where public.monitoring_availability_slots.created_by=actor
      and public.monitoring_availability_slots.status='available'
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


create or replace function public.book_monitoring_slot_with_pdf(target_slot_id uuid,target_pdf_path text)
returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); s public.monitoring_availability_slots%rowtype; token uuid:=gen_random_uuid(); result uuid;
begin
 if actor is null or not exists(select 1 from public.profiles where id=actor and role='student') then raise exception 'Ação exclusiva para alunos.'; end if;
 if target_pdf_path is null or split_part(target_pdf_path,'/',1)<>actor::text or length(target_pdf_path)>500 or not exists(select 1 from storage.objects o where o.bucket_id='monitoring-essays' and o.name=target_pdf_path and o.metadata->>'mimetype'='application/pdf') then raise exception 'Anexe a redação em PDF.'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text,3));
 select * into s from public.monitoring_availability_slots where id=target_slot_id for update;
 if not found or s.status<>'available' or s.starts_at<=now() or not exists(select 1 from public.corrector_profiles c where c.profile_id=s.created_by and c.is_enabled) then raise exception 'Horário indisponível.'; end if;
 if (select coalesce(sum(amount_delta),0) from public.monitoring_wallet_transactions where student_id=actor)<1 or (select coalesce(sum(amount_delta),0) from public.monitoring_credit_transactions where student_id=actor)<1 then raise exception 'Crédito ou limite de monitoria insuficiente.'; end if;
 update public.monitoring_availability_slots set status='booked',booked_by=actor,essay_pdf_path=target_pdf_path,booking_token=token,corrector_confirmed_at=null where id=s.id;
 insert into public.monitoring_wallet_transactions(student_id,amount_delta,transaction_type,description,idempotency_key,created_by) values(actor,-1,'debit','Reserva de monitoria de redação','monitoring-wallet-debit:'||token,actor) returning id into result;
 insert into public.monitoring_credit_transactions(student_id,amount_delta,transaction_type,description,idempotency_key,created_by) values(actor,-1,'booking','Uso do limite de monitoria','monitoring-booking-limit:'||token,actor);
 return result;
end; $$;
revoke all on function public.book_monitoring_slot_with_pdf(uuid,text) from public,anon;
grant execute on function public.book_monitoring_slot_with_pdf(uuid,text) to authenticated;
-- Close the previous RPC that accepted a reservation without a PDF.
revoke execute on function public.book_monitoring_slot(uuid) from public,anon,authenticated;

-- Cancel or move a reservation atomically; old slot remains as audit history.
create or replace function public.student_change_monitoring_booking(target_slot_id uuid,new_slot_id uuid default null)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); s public.monitoring_availability_slots%rowtype; dest public.monitoring_availability_slots%rowtype; token uuid;
begin
 if actor is null then raise exception 'Faça login.'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text,3));
 select * into s from public.monitoring_availability_slots where id=target_slot_id and booked_by=actor for update;
 if not found or s.status<>'booked' or s.starts_at<=now() then raise exception 'A reserva não pode mais ser alterada.'; end if;
 token:=coalesce(s.booking_token,s.id);
 if new_slot_id is not null then
  if s.essay_pdf_path is null then raise exception 'Esta reserva antiga não tem PDF. Cancele e reserve novamente com o arquivo.'; end if;
  select * into dest from public.monitoring_availability_slots where id=new_slot_id for update;
  if not found or dest.status<>'available' or dest.starts_at<=now() or not exists(select 1 from public.corrector_profiles c where c.profile_id=dest.created_by and c.is_enabled) then raise exception 'Novo horário indisponível.'; end if;
  update public.monitoring_availability_slots set status='booked',booked_by=actor,essay_pdf_path=s.essay_pdf_path,booking_token=token,corrector_confirmed_at=null where id=dest.id;
  insert into public.user_notifications(user_id,notification_type,title,body,href,in_app_visible) values(dest.created_by,'monitoring_rescheduled','Monitoria reagendada','Um aluno reservou um novo horário em sua agenda.','/corrector/monitoria',true);
 else
  insert into public.monitoring_wallet_transactions(student_id,amount_delta,transaction_type,description,idempotency_key,created_by) values(actor,1,'refund','Crédito devolvido por cancelamento de monitoria','monitoring-wallet-refund:'||token,actor) on conflict(idempotency_key) do nothing;
  insert into public.monitoring_credit_transactions(student_id,amount_delta,transaction_type,description,idempotency_key,created_by) values(actor,1,'refund','Limite devolvido por cancelamento de monitoria','monitoring-booking-refund:'||token,actor) on conflict(idempotency_key) do nothing;
 end if;
 update public.monitoring_availability_slots set status='cancelled',cancelled_at=now(),cancellation_reason=case when new_slot_id is null then 'Cancelada pelo aluno' else 'Reagendada pelo aluno' end where id=s.id;
 insert into public.monitoring_availability_slots(starts_at,ends_at,created_by) values(s.starts_at,s.ends_at,s.created_by);
 if s.created_by is not null then insert into public.user_notifications(user_id,notification_type,title,body,href,in_app_visible) values(s.created_by,'monitoring_cancelled','Horário liberado','O aluno cancelou ou reagendou a monitoria. O horário anterior foi liberado.','/corrector/monitoria',true); end if;
end; $$;
revoke all on function public.student_change_monitoring_booking(uuid,uuid) from public,anon;
grant execute on function public.student_change_monitoring_booking(uuid,uuid) to authenticated;

-- The professional still refunds against the original booking token, even
-- if the student has moved the reservation to a different slot.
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

  select * into slot_row from public.monitoring_availability_slots where id=target_slot_id and created_by=actor;
  if not found or slot_row.booked_by is null then raise exception 'Reserva inválida.'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(slot_row.booked_by::text,3));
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
    'monitoring-wallet-refund:' || coalesce(slot_row.booking_token,slot_row.id)::text, actor
  ) on conflict (idempotency_key) do nothing;

  insert into public.monitoring_credit_transactions(
    student_id, amount_delta, transaction_type, description, idempotency_key, created_by
  ) values (
    slot_row.booked_by, 1, 'refund',
    'Devolução do limite de monitoria após cancelamento em ' ||
      to_char(slot_row.starts_at at time zone 'America/Recife','DD/MM/YYYY HH24:MI'),
    'monitoring-booking-refund:' || coalesce(slot_row.booking_token,slot_row.id)::text, actor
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

-- Read only one's own attached document, or the assigned monitor's.
create or replace function public.monitoring_pdf_path(target_slot_id uuid)
returns text language sql stable security definer set search_path='' as $$
 select s.essay_pdf_path from public.monitoring_availability_slots s where s.id=target_slot_id and (
  s.booked_by=auth.uid() or public.is_admin() or
  (s.created_by=auth.uid() and s.status='booked' and exists(select 1 from public.corrector_profiles c where c.profile_id=auth.uid() and c.is_enabled))
 );
$$;
revoke all on function public.monitoring_pdf_path(uuid) from public,anon;
grant execute on function public.monitoring_pdf_path(uuid) to authenticated;

-- A cancellation releases the simulado slot. A new booking has its own
-- unique debit ID, not a key derived from a reused availability slot.
alter table public.accompaniment_availability_slots drop constraint if exists accompaniment_availability_slots_status_check;
alter table public.accompaniment_availability_slots add constraint accompaniment_availability_slots_status_check check(status in ('available','booked','blocked'));
alter table public.accompaniment_bookings drop constraint if exists accompaniment_bookings_slot_id_key;
create unique index if not exists accompaniment_one_active_booking on public.accompaniment_bookings(slot_id) where status<>'cancelled';
create or replace function public.book_accompaniment_slot(
  target_slot_id uuid,
  target_simulado_path text default null,
  target_student_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  slot_row public.accompaniment_availability_slots%rowtype;
  wallet_balance bigint;
  booking_id uuid;
  debit_id uuid;
begin
  if actor is null or not exists (
    select 1 from public.profiles where id = actor and role = 'student'::public.app_role
  ) then raise exception 'Apenas alunos podem agendar acompanhamento.'; end if;

  if target_simulado_path is null or (
    split_part(target_simulado_path, '/', 1) <> actor::text
    or length(target_simulado_path) > 500
    or not exists (
      select 1 from storage.objects o
      where o.bucket_id = 'simulado-acompanhamento' and o.name = target_simulado_path
    )
  ) then raise exception 'Arquivo de simulado inválido.'; end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text, 8703));
  select * into slot_row from public.accompaniment_availability_slots
  where id = target_slot_id for update;
  if not found or slot_row.status <> 'available' then raise exception 'Esse horário não está mais disponível.'; end if;
  if not exists(select 1 from public.accompaniment_monitor_profiles m where m.profile_id=slot_row.monitor_id and m.is_enabled) then raise exception 'Monitor indisponível.'; end if;
  if slot_row.starts_at <= now() then raise exception 'Não é possível reservar um horário passado.'; end if;

  select coalesce(sum(amount_delta),0) into wallet_balance
  from public.accompaniment_wallet_transactions where student_id = actor;
  if wallet_balance < 1 then raise exception 'Você não possui créditos de acompanhamento disponíveis.'; end if;

  update public.accompaniment_availability_slots
  set status = 'booked', booked_by = actor
  where id = target_slot_id and status = 'available';
  if not found then raise exception 'Esse horário acabou de ser reservado.'; end if;

  insert into public.accompaniment_wallet_transactions(
    student_id, amount_delta, transaction_type, description, idempotency_key, created_by
  ) values (
    actor, -1, 'debit',
    'Crédito de acompanhamento utilizado em ' ||
      to_char(slot_row.starts_at at time zone 'America/Recife', 'DD/MM/YYYY HH24:MI'),
    'accompaniment-slot-debit:' || gen_random_uuid()::text, actor
  ) returning id into debit_id;

  insert into public.accompaniment_bookings(
    slot_id, student_id, monitor_id, wallet_transaction_id, simulado_path, student_notes
  ) values (
    target_slot_id, actor, slot_row.monitor_id, debit_id, target_simulado_path,
    nullif(left(coalesce(target_student_notes,''),3000),'')
  ) returning id into booking_id;
  return booking_id;
end;
$$;

create or replace function public.monitor_set_accompaniment_slot(
  slot_start timestamptz,
  make_available boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare actor uuid := (select auth.uid()); slot_id uuid;
begin
  if actor is null or not exists (
    select 1 from public.accompaniment_monitor_profiles
    where profile_id = actor and is_enabled = true
  ) then raise exception 'Apenas monitores de acompanhamento habilitados podem alterar a agenda.'; end if;
  if slot_start <= now() then raise exception 'Só é possível liberar horários futuros.'; end if;
  if make_available then
    insert into public.accompaniment_availability_slots(monitor_id, starts_at, ends_at, status)
    values (actor, slot_start, slot_start + interval '30 minutes', 'available')
    on conflict (monitor_id, starts_at) do update
      set status = 'available', booked_by = null
      where public.accompaniment_availability_slots.status in ('available','blocked')
    returning id into slot_id;
    if slot_id is null then raise exception 'Esse horário já está reservado.'; end if;
  else
    update public.accompaniment_availability_slots set status='blocked'
    where monitor_id = actor and starts_at = slot_start and status in ('available','blocked')
    returning id into slot_id;
  end if;
  return slot_id;
end;
$$;

-- Keep the same booking and diagnostic when changing to another time with
-- the same monitor. The previous appointment time is retained in history.
create table if not exists public.student_booking_changes(
 id uuid primary key default gen_random_uuid(),student_id uuid not null references public.profiles(id) on delete cascade,
 service text not null,booking_id uuid not null,previous_start timestamptz,new_start timestamptz,created_at timestamptz not null default now()
);
alter table public.student_booking_changes enable row level security;
revoke all on public.student_booking_changes from public,anon,authenticated;
grant select on public.student_booking_changes to authenticated;
drop policy if exists own_booking_changes_read on public.student_booking_changes;
create policy own_booking_changes_read on public.student_booking_changes for select to authenticated using(student_id=auth.uid() or public.pedagogical_scopes(student_id) && array['admin','mentorship']);

create or replace function public.student_change_accompaniment_booking(target_booking uuid,new_slot_id uuid default null)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); b public.accompaniment_bookings%rowtype; s public.accompaniment_availability_slots%rowtype; dest public.accompaniment_availability_slots%rowtype;
begin
 if actor is null then raise exception 'Faça login.'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text,8703));
 select * into b from public.accompaniment_bookings where id=target_booking and student_id=actor for update;
 if not found or b.status<>'scheduled' then raise exception 'Atendimento não pode mais ser alterado.'; end if;
 select * into s from public.accompaniment_availability_slots where id=b.slot_id for update;
 if not found or s.starts_at<=now() or s.status<>'booked' or s.booked_by is distinct from actor then raise exception 'Atendimento já iniciado ou indisponível.'; end if;
 if new_slot_id is null then
  update public.accompaniment_bookings set status='cancelled',updated_at=now() where id=b.id;
  insert into public.accompaniment_wallet_transactions(student_id,amount_delta,transaction_type,description,idempotency_key,created_by)
  select actor,1,'refund','Crédito de simulado devolvido por cancelamento','accompaniment-booking-refund:'||b.id,actor
  where exists(select 1 from public.accompaniment_wallet_transactions t where t.id=b.wallet_transaction_id and t.student_id=actor and t.amount_delta=-1) on conflict(idempotency_key) do nothing;
 else
  select * into dest from public.accompaniment_availability_slots where id=new_slot_id for update;
  if not found or dest.status<>'available' or dest.starts_at<=now() or dest.monitor_id<>b.monitor_id then raise exception 'Selecione um horário disponível com o mesmo monitor.'; end if;
  update public.accompaniment_availability_slots set status='booked',booked_by=actor where id=dest.id;
  update public.accompaniment_bookings set slot_id=dest.id,updated_at=now() where id=b.id;
 end if;
 update public.accompaniment_availability_slots set status='available',booked_by=null where id=s.id;
 insert into public.student_booking_changes(student_id,service,booking_id,previous_start,new_start) values(actor,'simulado',b.id,s.starts_at,dest.starts_at);
 insert into public.user_notifications(user_id,notification_type,title,body,href,in_app_visible) values(b.monitor_id,'appointment_changed','Atendimento de simulado alterado','O aluno cancelou ou reagendou a consulta. Confira sua agenda.','/acompanhamento-monitor',true);
end; $$;
revoke all on function public.student_change_accompaniment_booking(uuid,uuid) from public,anon;
grant execute on function public.student_change_accompaniment_booking(uuid,uuid) to authenticated;

-- Mentorship: existing credit trigger handles refund. Rescheduling keeps
-- the original session (and original debit) and checks the weekly agenda.
create or replace function public.student_change_mentorship_booking(target_id uuid,is_request boolean,new_start timestamptz default null)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); e public.mentorship_enrollments%rowtype; r public.mentorship_session_requests%rowtype; s public.mentorship_sessions%rowtype; old_start timestamptz; duration integer; local_start timestamp; minutes integer; slot public.mentorship_weekly_availability%rowtype;
begin
 if actor is null then raise exception 'Faça login.'; end if;
 if is_request then
  select * into r from public.mentorship_session_requests where id=target_id and student_id=actor for update;
  if not found or r.status<>'pending' then raise exception 'Solicitação indisponível.'; end if;
  select * into e from public.mentorship_enrollments where id=r.enrollment_id and student_id=actor;
  old_start:=r.requested_at;duration:=r.duration_minutes;
 else
  select ms.* into s from public.mentorship_sessions ms join public.mentorship_enrollments me on me.id=ms.enrollment_id where ms.id=target_id and me.student_id=actor for update of ms;
  if not found or s.status<>'scheduled' then raise exception 'Encontro indisponível.'; end if;
  select * into e from public.mentorship_enrollments where id=s.enrollment_id and student_id=actor;
  old_start:=s.scheduled_at;duration:=s.duration_minutes;
 end if;
 if e.id is null or old_start<=now() then raise exception 'Não é possível alterar encontro iniciado.'; end if;
 if e.mentor_id is not null then perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(e.mentor_id::text,8701)); end if;
 if new_start is null then
  if is_request then update public.mentorship_session_requests set status='cancelled',updated_at=now() where id=r.id;
  else update public.mentorship_sessions set status='cancelled',updated_at=now() where id=s.id;
   update public.mentorship_session_requests set status='cancelled',updated_at=now() where session_id=s.id and status='approved';
  end if;
 else
  if new_start<=now() or e.status<>'active' or e.mentor_id is null or (is_request and r.mentor_id is distinct from e.mentor_id) then raise exception 'Horário ou mentor inválido.'; end if;
  local_start:=new_start at time zone 'America/Recife';minutes:=extract(hour from local_start)::int*60+extract(minute from local_start)::int;
  select * into slot from public.mentorship_weekly_availability a where a.mentor_id=e.mentor_id and a.weekday=extract(dow from local_start)::int and a.active and extract(second from local_start)=0
   and minutes>=extract(hour from a.starts_at)::int*60+extract(minute from a.starts_at)::int
   and mod(minutes-(extract(hour from a.starts_at)::int*60+extract(minute from a.starts_at)::int),a.slot_minutes)=0
   and minutes+a.slot_minutes<=extract(hour from a.ends_at)::int*60+extract(minute from a.ends_at)::int limit 1;
  if not found then raise exception 'Horário fora da disponibilidade semanal.'; end if;
  duration:=slot.slot_minutes;
  if exists(select 1 from public.mentorship_sessions ms join public.mentorship_enrollments me on me.id=ms.enrollment_id where me.mentor_id=e.mentor_id and ms.status='scheduled' and ms.id is distinct from s.id and tstzrange(ms.scheduled_at,ms.scheduled_at+make_interval(mins=>ms.duration_minutes),'[)') && tstzrange(new_start,new_start+make_interval(mins=>duration),'[)'))
  or exists(select 1 from public.mentorship_session_requests mr where mr.mentor_id=e.mentor_id and mr.status='pending' and mr.id is distinct from r.id and tstzrange(mr.requested_at,mr.requested_at+make_interval(mins=>mr.duration_minutes),'[)') && tstzrange(new_start,new_start+make_interval(mins=>duration),'[)')) then raise exception 'Horário ocupado.'; end if;
  if is_request then update public.mentorship_session_requests set requested_at=new_start,duration_minutes=duration,updated_at=now() where id=r.id;
  else update public.mentorship_sessions set scheduled_at=new_start,duration_minutes=duration,updated_at=now() where id=s.id;
   update public.mentorship_session_requests set requested_at=new_start,duration_minutes=duration,updated_at=now() where session_id=s.id and status='approved';
  end if;
 end if;
 insert into public.student_booking_changes(student_id,service,booking_id,previous_start,new_start) values(actor,'mentorship',target_id,old_start,new_start);
 if e.mentor_id is not null then insert into public.user_notifications(user_id,notification_type,title,body,href,in_app_visible) values(e.mentor_id,'appointment_changed','Mentoria alterada','O aluno cancelou ou reagendou um encontro. Confira sua agenda.','/mentor/agenda',true); end if;
end; $$;
revoke all on function public.student_change_mentorship_booking(uuid,boolean,timestamptz) from public,anon;
grant execute on function public.student_change_mentorship_booking(uuid,boolean,timestamptz) to authenticated;

-- Private lessons are requests in the present application (no debit or
-- authoritative calendar yet); reschedule requests a new date for approval.
create or replace function public.student_change_lesson_request(target_id uuid,new_start timestamptz default null)
returns void language plpgsql security definer set search_path='' as $$
declare r public.private_lesson_requests%rowtype;
begin
 select * into r from public.private_lesson_requests where id=target_id and student_id=auth.uid() for update;
 if not found or r.status not in ('pending','accepted','scheduled') or (r.requested_at is not null and r.requested_at<=now()) then raise exception 'Solicitação indisponível.'; end if;
 if new_start is not null and new_start<=now() then raise exception 'Informe uma data futura.'; end if;
 update public.private_lesson_requests set status=case when new_start is null then 'cancelled' else 'pending' end,requested_at=coalesce(new_start,r.requested_at),updated_at=now() where id=r.id;
 insert into public.student_booking_changes(student_id,service,booking_id,previous_start,new_start) values(auth.uid(),'lesson',r.id,r.requested_at,new_start);
 insert into public.user_notifications(user_id,notification_type,title,body,href,in_app_visible) values(r.teacher_id,'appointment_changed','Solicitação de aula alterada','O aluno cancelou ou solicitou um novo horário. Confira as solicitações.','/professor',true);
end; $$;
revoke all on function public.student_change_lesson_request(uuid,timestamptz) from public,anon;
grant execute on function public.student_change_lesson_request(uuid,timestamptz) to authenticated;
commit;
