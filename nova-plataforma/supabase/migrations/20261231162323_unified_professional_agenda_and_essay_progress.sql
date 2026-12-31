-- Unified professional agenda. Existing bookings, credit debits and service-specific
-- scheduling systems remain the source of truth; all write paths share a conflict guard.
create schema if not exists agenda_private;
revoke all on schema agenda_private from public, anon, authenticated;
create table if not exists agenda_private.blocks (
 id uuid primary key default gen_random_uuid(),
 professional_id uuid not null references public.profiles(id) on delete cascade,
 starts_at timestamptz not null, ends_at timestamptz not null,
 label text not null default 'Compromisso pessoal',
 check (starts_at<ends_at and ends_at<=starts_at+interval '24 hours'),
 check (char_length(label) between 1 and 100)
);
alter table agenda_private.blocks enable row level security;
revoke all on agenda_private.blocks from public, anon, authenticated;
create index if not exists agenda_blocks_owner_start on agenda_private.blocks(professional_id,starts_at);
create or replace function agenda_private.is_professional(a uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select a is not null and not partner_private.is_partner(a) and (
 exists(select 1 from public.profiles where id=a and role in ('admin','mentor')) or
 exists(select 1 from public.mentor_profiles where profile_id=a and is_enabled) or
 exists(select 1 from public.corrector_profiles where profile_id=a and is_enabled) or
 exists(select 1 from public.accompaniment_monitor_profiles where profile_id=a and is_enabled) or
 exists(select 1 from public.interactive_monitor_profiles where profile_id=a and is_enabled) or
 exists(select 1 from public.private_teacher_profiles where profile_id=a and is_enabled))
$$;
-- All dates have half-open intervals; back-to-back appointments are allowed.
-- Recurring mentoring ranges are projected into the supplied bounded range.
create or replace function agenda_private.events(a uuid, lo timestamptz, hi timestamptz)
returns table(event_id text, service text, starts_at timestamptz, ends_at timestamptz, state text, label text)
language sql stable security definer set search_path='' as $$
 select t.event_id,t.service,t.starts_at,t.ends_at,t.state,t.label from (
 select s.id::text event_id,'redacao'::text service,s.starts_at,s.ends_at,s.status state,'Monitoria de redação'::text label
 from public.monitoring_availability_slots s where s.created_by=a and s.status in ('available','booked')
 union all
 select s.id::text,'simulado',s.starts_at,s.ends_at,s.status,'Monitoria de simulados'
 from public.accompaniment_availability_slots s where s.monitor_id=a and s.status in ('available','booked')
 union all
 select s.id::text,'individual',s.starts_at,s.ends_at,s.status,'Monitoria individual'
 from public.individual_monitoring_slots s where s.monitor_id=a and s.status in ('available','booked')
 union all
 select s.id::text,'interativa',s.starts_at,s.ends_at,'booked','Monitoria interativa'
 from public.interactive_monitoring_sessions s where s.created_by=a and s.status='scheduled'
 union all
 select s.id::text,'aula',s.requested_at,s.requested_at+interval '1 hour','booked','Aula particular'
 from public.private_lesson_requests s where s.teacher_id=a and s.status in ('accepted','scheduled') and s.requested_at is not null
 union all
 select s.id::text,'mentoria',s.scheduled_at,s.scheduled_at+make_interval(mins=>s.duration_minutes),'booked','Mentoria'
 from public.mentorship_sessions s join public.mentorship_enrollments e on e.id=s.enrollment_id where e.mentor_id=a and s.status='scheduled'
 union all
 select r.id::text,'mentoria',r.requested_at,r.requested_at+make_interval(mins=>r.duration_minutes),'pending','Mentoria'
 from public.mentorship_session_requests r where r.mentor_id=a and r.status='pending'
 union all
 select w.id::text||':'||d.day::date::text,'mentoria',
 (d.day::date+w.starts_at) at time zone 'America/Recife',
 (d.day::date+w.ends_at) at time zone 'America/Recife','available','Mentoria'
 from public.mentorship_weekly_availability w
 cross join lateral generate_series((lo at time zone 'America/Recife')::date,(hi at time zone 'America/Recife')::date,interval '1 day') d(day)
 where w.mentor_id=a and w.active and extract(dow from d.day)=w.weekday
 union all
 select 'weekly:'||w.weekday||':'||w.minute||':'||d.day::date::text,'redacao',
 (d.day::date::timestamp+make_interval(mins=>w.minute)) at time zone 'America/Recife',
 (d.day::date::timestamp+make_interval(mins=>w.minute+30)) at time zone 'America/Recife','available','Monitoria de redação'
 from public.essay_monitor_weekly_slots w
 cross join lateral generate_series((lo at time zone 'America/Recife')::date,(hi at time zone 'America/Recife')::date,interval '1 day') d(day)
 where w.monitor_id=a and extract(isodow from d.day)=w.weekday
 and not exists(select 1 from public.essay_monitor_weekly_exceptions x where x.monitor_id=a and x.starts_at=(d.day::date::timestamp+make_interval(mins=>w.minute)) at time zone 'America/Recife')
 and not exists(select 1 from public.monitoring_availability_slots x where x.created_by=a and x.starts_at=(d.day::date::timestamp+make_interval(mins=>w.minute)) at time zone 'America/Recife' and x.status in ('available','booked','cancelled'))
 union all
 select b.id::text,'bloqueio',b.starts_at,b.ends_at,'blocked',b.label from agenda_private.blocks b where b.professional_id=a
 ) t where t.starts_at<hi and t.ends_at>lo
$$;
create or replace function agenda_private.conflict(a uuid,svc text,lo timestamptz,hi timestamptz)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from agenda_private.events(a,lo,hi) x where x.service<>svc)
$$;
-- Lock all schedule writes in the same transaction; use an existing lock key
-- already held by the essay-monitor recurrence generator. No credit code is changed.
create or replace function agenda_private.guard()
returns trigger language plpgsql security definer set search_path='' as $$
declare a uuid; svc text; lo timestamptz; hi timestamptz; st text; previous jsonb;
begin
 if TG_OP='UPDATE' then previous:=to_jsonb(old); end if;
 case TG_TABLE_NAME
 when 'monitoring_availability_slots' then a:=new.created_by;svc:='redacao';lo:=new.starts_at;hi:=new.ends_at;st:=new.status;
 when 'accompaniment_availability_slots' then a:=new.monitor_id;svc:='simulado';lo:=new.starts_at;hi:=new.ends_at;st:=new.status;
 when 'individual_monitoring_slots' then a:=new.monitor_id;svc:='individual';lo:=new.starts_at;hi:=new.starts_at+interval '30 minutes';st:=new.status;
 when 'interactive_monitoring_sessions' then a:=new.created_by;svc:='interativa';lo:=new.starts_at;hi:=new.ends_at;st:=case when new.status='scheduled' then 'booked' else 'inactive' end;
 when 'private_lesson_requests' then a:=new.teacher_id;svc:='aula';lo:=new.requested_at;hi:=lo+interval '1 hour';st:=case when new.status in ('accepted','scheduled') then 'booked' else 'inactive' end;
 when 'mentorship_sessions' then select mentor_id into a from public.mentorship_enrollments where id=new.enrollment_id;svc:='mentoria';lo:=new.scheduled_at;hi:=lo+make_interval(mins=>new.duration_minutes);st:=case when new.status='scheduled' then 'booked' else 'inactive' end;
 when 'mentorship_session_requests' then a:=new.mentor_id;svc:='mentoria';lo:=new.requested_at;hi:=lo+make_interval(mins=>new.duration_minutes);st:=new.status;
 when 'blocks' then a:=new.professional_id;svc:='bloqueio';lo:=new.starts_at;hi:=new.ends_at;st:='blocked';
 end case;
 if svc<>'bloqueio' and st='blocked' then return new;end if;
 if a is null or lo is null or hi is null or hi<=now() or st not in ('available','booked','pending','blocked') then return new; end if;
 -- Preserve existing appointments when changing feedback/confirmation, and allow
 -- cancellation to release the original service even for legacy overlapping availability.
 if TG_OP='UPDATE' and previous->>'status'=to_jsonb(new)->>'status'
 and coalesce(previous->>'starts_at',previous->>'scheduled_at',previous->>'requested_at')=coalesce(to_jsonb(new)->>'starts_at',to_jsonb(new)->>'scheduled_at',to_jsonb(new)->>'requested_at')
 and (TG_TABLE_NAME='individual_monitoring_slots' or coalesce(previous->>'ends_at',previous->>'duration_minutes','')=coalesce(to_jsonb(new)->>'ends_at',to_jsonb(new)->>'duration_minutes',''))
 and coalesce(previous->>'created_by',previous->>'monitor_id',previous->>'mentor_id',previous->>'teacher_id',previous->>'enrollment_id','')=coalesce(to_jsonb(new)->>'created_by',to_jsonb(new)->>'monitor_id',to_jsonb(new)->>'mentor_id',to_jsonb(new)->>'teacher_id',to_jsonb(new)->>'enrollment_id','') then return new;end if;
 if TG_OP='UPDATE' and st='available' and previous->>'status'='booked' then return new;end if;
 perform pg_catalog.pg_advisory_xact_lock(83722906);
 if (svc='bloqueio' and exists(select 1 from agenda_private.events(a,lo,hi) e where e.state in ('booked','pending','blocked'))) or (svc<>'bloqueio' and agenda_private.conflict(a,svc,lo,hi)) then
  -- A recurring generator must never make existing pages fail on a conflict.
  if TG_TABLE_NAME='monitoring_availability_slots' and TG_OP='INSERT' and coalesce((to_jsonb(new)->>'weekly_generated')::boolean,false) then return null;end if;
  raise exception 'Este horário está reservado ou disponibilizado para outro serviço na sua agenda unificada.' using errcode='23P01';
 end if;
 
 return new;
end $$;
-- Weekly availability can be entered in either workspace. Reject overlaps
-- with the other recurring service before publishing.
create or replace function agenda_private.guard_weekly()
returns trigger language plpgsql security definer set search_path='' as $$
declare a uuid; d integer; m integer; n integer;
begin
 perform pg_catalog.pg_advisory_xact_lock(83722906);
 if TG_TABLE_NAME='mentorship_weekly_availability' then
  if not new.active then return new;end if;
  a:=new.mentor_id;d:=case when new.weekday=0 then 7 else new.weekday end;
  m:=extract(hour from new.starts_at)::integer*60+extract(minute from new.starts_at)::integer;
  n:=extract(hour from new.ends_at)::integer*60+extract(minute from new.ends_at)::integer;
  if exists(select 1 from public.essay_monitor_weekly_slots w where w.monitor_id=a and w.weekday=d and w.minute<n and w.minute+30>m) then raise exception 'Esta faixa coincide com sua disponibilidade de monitoria de redação.' using errcode='23P01'; end if;
 else
  a:=new.monitor_id;d:=new.weekday;m:=new.minute;n:=m+30;
  if exists(select 1 from public.mentorship_weekly_availability w where w.mentor_id=a and w.active and w.weekday=d%7 and extract(epoch from w.starts_at)/60<n and extract(epoch from w.ends_at)/60>m) then raise exception 'Este bloco coincide com sua disponibilidade de mentoria.' using errcode='23P01'; end if;
 end if;
 return new;
end $$;
do $$
declare tbl text;
begin
 foreach tbl in array array['monitoring_availability_slots','accompaniment_availability_slots','individual_monitoring_slots','interactive_monitoring_sessions','private_lesson_requests','mentorship_sessions','mentorship_session_requests'] loop
 execute format('drop trigger if exists rsa_unified_agenda_guard on public.%I',tbl);
 execute format('create trigger rsa_unified_agenda_guard before insert or update on public.%I for each row execute function agenda_private.guard()',tbl);
 end loop;
end $$;
drop trigger if exists rsa_unified_agenda_guard on agenda_private.blocks;
create trigger rsa_unified_agenda_guard before insert or update on agenda_private.blocks for each row execute function agenda_private.guard();
drop trigger if exists rsa_unified_weekly_guard on public.mentorship_weekly_availability;
create trigger rsa_unified_weekly_guard before insert or update on public.mentorship_weekly_availability for each row execute function agenda_private.guard_weekly();
drop trigger if exists rsa_unified_weekly_guard on public.essay_monitor_weekly_slots;
create trigger rsa_unified_weekly_guard before insert or update on public.essay_monitor_weekly_slots for each row execute function agenda_private.guard_weekly();

create or replace function public.my_unified_agenda(p_from timestamptz,p_to timestamptz)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a uuid:=auth.uid();
begin
 if not agenda_private.is_professional(a) then raise exception 'Acesso profissional necessário.';end if;
 if p_from is null or p_to is null or p_from>=p_to or p_to-p_from>interval '32 days' then raise exception 'Selecione até 32 dias.';end if;
 return coalesce((select jsonb_agg(to_jsonb(x) order by x.starts_at,x.service,x.state) from agenda_private.events(a,p_from,p_to) x),'[]'::jsonb);
end $$;
create or replace function public.save_professional_agenda_block(p_from timestamptz,p_to timestamptz,p_label text)
returns uuid language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid(); v uuid;
begin
 if not agenda_private.is_professional(a) then raise exception 'Acesso profissional necessário.';end if;
 if p_from is null or p_to is null or p_from<=now() or p_to<=p_from or p_to-p_from>interval '24 hours' or p_from>now()+interval '180 days' then raise exception 'Informe um bloqueio futuro de até 24 horas.';end if;
 insert into agenda_private.blocks(professional_id,starts_at,ends_at,label) values(a,p_from,p_to,coalesce(nullif(btrim(left(p_label,100)),''),'Compromisso pessoal')) returning id into v;return v;
end $$;
create or replace function public.remove_professional_agenda_block(p_id uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not agenda_private.is_professional(auth.uid()) then raise exception 'Acesso profissional necessário.';end if;
 delete from agenda_private.blocks where id=p_id and professional_id=auth.uid();
end $$;
-- Return ONLY available mentorship timestamps for the student's own active enrollment.
-- No appointment details or personal block labels are returned.
create or replace function public.student_available_mentorship_slots(p_enrollment uuid)
returns table(starts_at timestamptz,duration integer) language plpgsql stable security definer set search_path='' as $$
declare a uuid:=auth.uid(); m uuid;
begin
 select e.mentor_id into m from public.mentorship_enrollments e where e.id=p_enrollment and e.student_id=a and e.status='active';
 if a is null or m is null or partner_private.is_partner(a) then return;end if;
 return query
 select distinct t.start_at,w.slot_minutes from public.mentorship_weekly_availability w
 cross join generate_series(0,20) d(n)
 cross join lateral generate_series(0, greatest(0, (extract(epoch from (w.ends_at-w.starts_at))/60)::int-w.slot_minutes),w.slot_minutes) g(mins)
 cross join lateral (select (((now() at time zone 'America/Recife')::date+d.n+w.starts_at)+make_interval(mins=>g.mins)) at time zone 'America/Recife' as start_at) t
 where w.mentor_id=m and w.active and w.weekday=extract(dow from (now() at time zone 'America/Recife')::date+d.n)
 and extract(epoch from (w.ends_at-w.starts_at))/60>=w.slot_minutes and w.starts_at+make_interval(mins=>g.mins+w.slot_minutes)<=w.ends_at and t.start_at>now()
 and not exists(select 1 from agenda_private.events(m,t.start_at,t.start_at+make_interval(mins=>w.slot_minutes)) e where e.service<>'mentoria' or e.state<>'available')
 order by t.start_at,w.slot_minutes;
end $$;
create or replace function public.list_available_unified_simulado_slots()
returns table(id uuid,starts_at timestamptz,ends_at timestamptz,monitor_id uuid) language sql stable security definer set search_path='' as $$
 select s.id,s.starts_at,s.ends_at,s.monitor_id from public.accompaniment_availability_slots s
 join public.accompaniment_monitor_profiles p on p.profile_id=s.monitor_id and p.is_enabled
 where auth.uid() is not null and exists(select 1 from public.profiles where id=auth.uid() and role='student')
 and not partner_private.is_partner(auth.uid()) and s.status='available' and s.starts_at>now()
 and not agenda_private.conflict(s.monitor_id,'simulado',s.starts_at,s.ends_at)
 order by s.starts_at limit 100
$$;
-- Only own active mentorship, or administrator. Return short indicators, not the
-- student's essays, responses, or private learning records.
create or replace function public.mentor_card_alerts()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a uuid:=auth.uid(); result jsonb;
begin
 if a is null or not (public.is_admin() or exists(select 1 from public.mentorship_enrollments where mentor_id=a)) then return '[]'::jsonb;end if;
 select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) into result from (
 select e.id enrollment_id,
 (select count(*) from public.mentorship_goals g where g.enrollment_id=e.id and g.status<>'completed' and g.due_date<(now() at time zone 'America/Recife')::date) overdue,
 (select count(*) from public.mentorship_performance_alerts v where v.enrollment_id=e.id and v.source_type='simulado' and v.created_at>now()-interval '30 days') simulado_drop,
 (select count(*) from public.mentorship_performance_alerts v where v.enrollment_id=e.id and v.source_type='essay' and v.created_at>now()-interval '30 days') essay_drop,
 (select count(*) from public.mentorship_missed_commitments c where c.enrollment_id=e.id and c.due_day>=(now() at time zone 'America/Recife')::date-7) missed,
 greatest(0,((now() at time zone 'America/Recife')::date-(coalesce((select max(submitted_at) from public.essays s where s.student_id=e.student_id and s.status not in ('draft','cancelled')),e.created_at) at time zone 'America/Recife')::date)) essay_days,
 (select count(*) from public.qb_attempts q where q.user_id=e.student_id and q.created_at>=now()-interval '7 days') questions,
 e.admin_notes
 from public.mentorship_enrollments e where e.status='active' and (e.mentor_id=a or public.is_admin())
 ) x;
 return result;
end $$;
-- Student's own valid essay submissions only; canceled drafts do not grant progress.
create or replace function public.my_essay_streak()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a uuid:=auth.uid(); n integer; streak integer:=0; w date; weeks date[];
begin
 if a is null then return null;end if;
 select count(*),coalesce(array_agg(distinct date_trunc('week',submitted_at at time zone 'America/Recife')::date),'{}') into n,weeks
 from public.essays where student_id=a and status in ('submitted','assigned','in_review','returned') and submitted_at is not null;
 w:=date_trunc('week',now() at time zone 'America/Recife')::date;
 if not w=any(weeks) then w:=w-7;end if;
 while w=any(weeks) loop streak:=streak+1;w:=w-7;end loop;
 return jsonb_build_object('total',n,'streak',streak,'this_week',date_trunc('week',now() at time zone 'America/Recife')::date=any(weeks));
end $$;
revoke all on all functions in schema agenda_private from public, anon, authenticated;
revoke all on function public.my_unified_agenda(timestamptz,timestamptz),public.save_professional_agenda_block(timestamptz,timestamptz,text),public.remove_professional_agenda_block(uuid),public.student_available_mentorship_slots(uuid),public.list_available_unified_simulado_slots(),public.mentor_card_alerts(),public.my_essay_streak() from public, anon;
grant execute on function public.my_unified_agenda(timestamptz,timestamptz),public.save_professional_agenda_block(timestamptz,timestamptz,text),public.remove_professional_agenda_block(uuid),public.student_available_mentorship_slots(uuid),public.list_available_unified_simulado_slots(),public.mentor_card_alerts(),public.my_essay_streak() to authenticated;

-- Keep service-specific student RPC contracts unchanged; remove overlapping times.
CREATE OR REPLACE FUNCTION public.list_student_monitoring_slots()
 RETURNS TABLE(id uuid, starts_at timestamp with time zone, ends_at timestamp with time zone, status text, booked_by uuid, corrector_name text)
 LANGUAGE plpgsql
 SECURITY DEFINER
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
      (s.status = 'available' and not agenda_private.conflict(s.created_by,'redacao',s.starts_at,s.ends_at))
      or s.booked_by = auth.uid()
    )
  order by s.starts_at;
end;
$function$;
CREATE OR REPLACE FUNCTION public.list_individual_monitoring_slots()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a uuid:=auth.uid();
begin
 if a is null or not exists(select 1 from public.profiles where id=a and role='student') or partner_private.is_partner(a) then raise exception 'Acesso indisponível.';end if;
 return coalesce((select jsonb_agg(to_jsonb(t) order by t.starts_at) from (
 select s.id,s.subject_id,d.name subject_name,p.full_name monitor_name,s.starts_at,s.ends_at from public.individual_monitoring_slots s
 join public.interactive_monitor_profiles m on m.profile_id=s.monitor_id and m.is_enabled
 join public.interactive_monitor_subjects ms on ms.monitor_id=s.monitor_id and ms.subject_id=s.subject_id
 join public.private_lesson_subjects d on d.id=s.subject_id and d.is_active join public.profiles p on p.id=s.monitor_id
 where s.status='available' and not agenda_private.conflict(s.monitor_id,'individual',s.starts_at,s.ends_at) and s.starts_at>now() and s.starts_at<=now()+interval '30 days' order by s.starts_at limit 250
 )t),'[]'::jsonb);
end;$function$;

