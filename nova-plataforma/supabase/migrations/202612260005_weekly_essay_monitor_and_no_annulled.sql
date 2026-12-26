-- Fixed weekly schedule: the existing dated slot and booking remain authoritative.
alter table public.monitoring_availability_slots add column weekly_generated boolean not null default false;
create table public.essay_monitor_weekly_slots(
 monitor_id uuid not null references public.profiles(id) on delete cascade,
 weekday smallint not null check(weekday between 1 and 7),
 minute smallint not null check(minute between 300 and 1290 and minute%30=0),
 primary key(monitor_id,weekday,minute),
 unique(weekday,minute)
);
create table public.essay_monitor_weekly_exceptions(
 monitor_id uuid not null references public.profiles(id) on delete cascade,
 starts_at timestamptz not null,
 primary key(monitor_id,starts_at)
);
alter table public.essay_monitor_weekly_slots enable row level security;
alter table public.essay_monitor_weekly_exceptions enable row level security;
revoke all on public.essay_monitor_weekly_slots,public.essay_monitor_weekly_exceptions from public,anon,authenticated;

create function public.sync_essay_monitor_weekly_slots(p_monitor uuid default null) returns void
language plpgsql security definer set search_path='' as $$
begin
 perform pg_catalog.pg_advisory_xact_lock(83722906);
 -- Remove only generated, unreserved future slots whose recurrence was removed or disabled.
 delete from public.monitoring_availability_slots s
 where s.weekly_generated and s.status='available' and s.starts_at>now()
 and (p_monitor is null or s.created_by=p_monitor)
 and not exists(select 1 from public.essay_monitor_weekly_slots w join public.corrector_profiles cp on cp.profile_id=w.monitor_id
 join public.profiles p on p.id=w.monitor_id
 where w.monitor_id=s.created_by and cp.is_enabled and p.role in ('corrector','mentor')
 and w.weekday=extract(isodow from s.starts_at at time zone 'America/Recife')
 and w.minute=extract(hour from s.starts_at at time zone 'America/Recife')*60+extract(minute from s.starts_at at time zone 'America/Recife'));
 insert into public.monitoring_availability_slots(starts_at,ends_at,created_by,weekly_generated)
 select t.start_at,t.start_at+interval '30 minutes',w.monitor_id,true
 from public.essay_monitor_weekly_slots w
 join public.corrector_profiles cp on cp.profile_id=w.monitor_id and cp.is_enabled
 join public.profiles p on p.id=w.monitor_id and p.role in ('corrector','mentor')
 cross join generate_series(0,59) as d(n)
 cross join lateral (select (((now() at time zone 'America/Recife')::date+d.n)::timestamp+make_interval(mins=>w.minute)) at time zone 'America/Recife' as start_at) t
 where (p_monitor is null or w.monitor_id=p_monitor)
 and extract(isodow from t.start_at at time zone 'America/Recife')=w.weekday and t.start_at>now()
 and not exists(select 1 from public.essay_monitor_weekly_exceptions e where e.monitor_id=w.monitor_id and e.starts_at=t.start_at)
 and not exists(select 1 from public.monitoring_availability_slots c where c.created_by=w.monitor_id and c.starts_at=t.start_at and c.status='cancelled' and c.weekly_generated)
 on conflict(starts_at) where status<>'cancelled' do nothing;
end; $$;
revoke all on function public.sync_essay_monitor_weekly_slots(uuid) from public,anon,authenticated;

create function public.get_essay_monitor_weekly_slots() returns jsonb
language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid();
begin
 if a is null or not exists(select 1 from public.corrector_profiles cp join public.profiles p on p.id=cp.profile_id where cp.profile_id=a and cp.is_enabled and p.role in ('corrector','mentor')) then raise exception 'Acesso restrito a monitores habilitados.'; end if;
 perform public.sync_essay_monitor_weekly_slots(a);
 return coalesce((select jsonb_agg(jsonb_build_object('day',weekday,'minute',minute) order by weekday,minute) from public.essay_monitor_weekly_slots where monitor_id=a),'[]'::jsonb);
end; $$;

create function public.save_essay_monitor_weekly_slots(p_slots jsonb) returns integer
language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid(); x jsonb; d int; m int; requested int;
begin
 if a is null or not exists(select 1 from public.corrector_profiles cp join public.profiles p on p.id=cp.profile_id where cp.profile_id=a and cp.is_enabled and p.role in ('corrector','mentor')) then raise exception 'Acesso restrito a monitores habilitados.'; end if;
 if jsonb_typeof(p_slots) is distinct from 'array' or jsonb_array_length(p_slots)>238 then raise exception 'Selecione até 238 blocos semanais.'; end if;
 perform pg_catalog.pg_advisory_xact_lock(83722906);
 for x in select value from jsonb_array_elements(p_slots) loop
  if jsonb_typeof(x->'day') is distinct from 'number' or jsonb_typeof(x->'minute') is distinct from 'number' then raise exception 'Horário inválido.'; end if;
  d:=(x->>'day')::int; m:=(x->>'minute')::int;
  if d not between 1 and 7 or m not between 300 and 1290 or m%30<>0 then raise exception 'Horário inválido.'; end if;
  if exists(select 1 from public.essay_monitor_weekly_slots w where w.weekday=d and w.minute=m and w.monitor_id<>a) then raise exception 'Um outro monitor já possui um horário fixo neste bloco (% às %:%).',d,m/60,lpad((m%60)::text,2,'0'); end if;
 end loop;
 delete from public.essay_monitor_weekly_slots w where w.monitor_id=a and not exists(select 1 from jsonb_array_elements(p_slots) e(value) where (e.value->>'day')::int=w.weekday and (e.value->>'minute')::int=w.minute);
 insert into public.essay_monitor_weekly_slots(monitor_id,weekday,minute)
 select distinct a,(e.value->>'day')::int,(e.value->>'minute')::int from jsonb_array_elements(p_slots) e(value) on conflict do nothing;
 perform public.sync_essay_monitor_weekly_slots(a);
 -- Report future occurrences blocked by a different monitor's existing dated availability/reservation.
 select count(*) into requested from public.essay_monitor_weekly_slots w
 cross join generate_series(0,59) d(n)
 cross join lateral (select (((now() at time zone 'America/Recife')::date+d.n)::timestamp+make_interval(mins=>w.minute)) at time zone 'America/Recife' as start_at) t
 join public.monitoring_availability_slots s on s.starts_at=t.start_at and s.status<>'cancelled' and s.created_by is distinct from a
 where w.monitor_id=a and extract(isodow from t.start_at at time zone 'America/Recife')=w.weekday and t.start_at>now();
 return requested;
end; $$;
revoke all on function public.get_essay_monitor_weekly_slots(),public.save_essay_monitor_weekly_slots(jsonb) from public,anon,authenticated;
grant execute on function public.get_essay_monitor_weekly_slots(),public.save_essay_monitor_weekly_slots(jsonb) to authenticated;

CREATE OR REPLACE FUNCTION public.corrector_set_monitoring_slot(slot_start timestamp with time zone, make_available boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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

  perform pg_catalog.pg_advisory_xact_lock(83722906);
  if make_available then
    delete from public.essay_monitor_weekly_exceptions where monitor_id=actor and starts_at=slot_start;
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
    if exists(select 1 from public.essay_monitor_weekly_slots w where w.monitor_id=actor and w.weekday=extract(isodow from slot_start at time zone 'America/Recife') and w.minute=extract(hour from slot_start at time zone 'America/Recife')*60+extract(minute from slot_start at time zone 'America/Recife')) then
      insert into public.essay_monitor_weekly_exceptions(monitor_id,starts_at) values(actor,slot_start) on conflict do nothing;
    end if;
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
$function$
;

CREATE OR REPLACE FUNCTION public.list_corrector_monitoring_slots(range_start timestamp with time zone, range_end timestamp with time zone)
 RETURNS TABLE(id uuid, starts_at timestamp with time zone, ends_at timestamp with time zone, status text, booked_by uuid, student_name text, corrector_confirmed_at timestamp with time zone, cancelled_at timestamp with time zone, cancellation_reason text)
 LANGUAGE plpgsql
 VOLATILE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  perform public.sync_essay_monitor_weekly_slots(actor);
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
$function$
;

CREATE OR REPLACE FUNCTION public.list_student_monitoring_slots()
 RETURNS TABLE(id uuid, starts_at timestamp with time zone, ends_at timestamp with time zone, status text, booked_by uuid, corrector_name text)
 LANGUAGE plpgsql
 VOLATILE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if auth.uid() is null then return; end if;
  perform public.sync_essay_monitor_weekly_slots(null);
  return query select
    s.id,
    s.starts_at,
    s.ends_at,
    s.status::text,
    s.booked_by,
    coalesce(
      nullif(trim(p.full_name), ''),
      'Monitor sem nome cadastrado'
    ) as corrector_name
  from public.monitoring_availability_slots s
  join public.profiles p on p.id = s.created_by
  where auth.uid() is not null
    and s.starts_at >= now()
    and (
      s.status = 'available'
      or s.booked_by = auth.uid()
    )
  order by s.starts_at;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.student_change_monitoring_booking(target_slot_id uuid, new_slot_id uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid:=auth.uid(); s public.monitoring_availability_slots%rowtype; dest public.monitoring_availability_slots%rowtype; token uuid;
begin
 if actor is null then raise exception 'Faça login.'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text,3));
 select * into s from public.monitoring_availability_slots where id=target_slot_id and booked_by=actor for update;
 if not found or s.status<>'booked' or s.starts_at<=now() then raise exception 'A reserva não pode mais ser alterada.'; end if;
 token:=coalesce(s.booking_token,s.id);
 if new_slot_id is not null then
  select * into dest from public.monitoring_availability_slots where id=new_slot_id for update;
  if not found or dest.status<>'available' or dest.starts_at<=now() or not exists(select 1 from public.corrector_profiles c where c.profile_id=dest.created_by and c.is_enabled) then raise exception 'Novo horário indisponível.'; end if;
  update public.monitoring_availability_slots set status='booked',booked_by=actor,essay_pdf_path=s.essay_pdf_path,booking_token=token,corrector_confirmed_at=null where id=dest.id;
  insert into public.essay_monitoring_intakes(booking_id,kind,topic,goal,preferred_rubric_id,preferred_rubric_title)
  select dest.id,i.kind,i.topic,i.goal,i.preferred_rubric_id,i.preferred_rubric_title from public.essay_monitoring_intakes i where i.booking_id=s.id;
  insert into public.user_notifications(user_id,notification_type,title,body,href,in_app_visible) values(dest.created_by,'monitoring_rescheduled','Monitoria reagendada','Um aluno reservou um novo horário em sua agenda.','/corrector/monitoria',true);
 else
  insert into public.monitoring_wallet_transactions(student_id,amount_delta,transaction_type,description,idempotency_key,created_by) values(actor,1,'refund','Crédito devolvido por cancelamento de monitoria','monitoring-wallet-refund:'||token,actor) on conflict(idempotency_key) do nothing;
  insert into public.monitoring_credit_transactions(student_id,amount_delta,transaction_type,description,idempotency_key,created_by) values(actor,1,'refund','Limite devolvido por cancelamento de monitoria','monitoring-booking-refund:'||token,actor) on conflict(idempotency_key) do nothing;
 end if;
 update public.monitoring_availability_slots set status='cancelled',cancelled_at=now(),cancellation_reason=case when new_slot_id is null then 'Cancelada pelo aluno' else 'Reagendada pelo aluno' end where id=s.id;
 insert into public.monitoring_availability_slots(starts_at,ends_at,created_by,weekly_generated) values(s.starts_at,s.ends_at,s.created_by,s.weekly_generated);
 if s.created_by is not null then insert into public.user_notifications(user_id,notification_type,title,body,href,in_app_visible) values(s.created_by,'monitoring_cancelled','Horário liberado','O aluno cancelou ou reagendou a monitoria. O horário anterior foi liberado.','/corrector/monitoria',true); end if;
end; $function$
;

update public.qb_questions set status='archived',review_note='Questão anulada no gabarito; excluída do banco ativo.',updated_at=now() where annulled and status<>'archived';
alter table public.qb_questions add constraint qb_no_annulled_active check(not annulled or status='archived');
