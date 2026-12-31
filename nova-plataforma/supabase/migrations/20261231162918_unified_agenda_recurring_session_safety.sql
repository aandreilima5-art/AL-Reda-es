-- Include recurring group lessons before occurrences materialize; skip legacy conflicts in generators.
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
 select 'interactive-weekly:'||w.subject_id::text||':'||d.day::date::text,'interativa',
 (d.day::date+w.starts_local) at time zone 'America/Recife',
 ((d.day::date+w.starts_local)+make_interval(mins=>w.duration_minutes)) at time zone 'America/Recife',
 'pending','Monitoria interativa · recorrente'
 from public.interactive_monitor_weekly_schedules w
 join public.interactive_monitor_profiles p on p.profile_id=w.monitor_id and p.is_enabled
 join public.interactive_monitor_subjects m on m.monitor_id=w.monitor_id and m.subject_id=w.subject_id
 join public.private_lesson_subjects subj on subj.id=w.subject_id and subj.is_active
 cross join lateral generate_series((lo at time zone 'America/Recife')::date,(hi at time zone 'America/Recife')::date,interval '1 day') d(day)
 where w.monitor_id=a and w.is_active and extract(isodow from d.day)=w.weekday
 and not exists(select 1 from public.interactive_monitoring_sessions x where x.weekly_monitor_id=a and x.subject_id=w.subject_id and x.occurrence_week=date_trunc('week',d.day)::date and x.status='scheduled')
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
  if TG_TABLE_NAME='interactive_monitoring_sessions' and to_jsonb(new)->>'weekly_monitor_id' is not null then return null;end if;
  raise exception 'Este horário está reservado ou disponibilizado para outro serviço na sua agenda unificada.' using errcode='23P01';
 end if;
 
 return new;
end $$;
create or replace function agenda_private.guard_weekly()
returns trigger language plpgsql security definer set search_path='' as $$
declare a uuid; d int; m int; n int; svc text;
begin
 perform pg_catalog.pg_advisory_xact_lock(83722906);
 case TG_TABLE_NAME
 when 'mentorship_weekly_availability' then
   if not new.active then return new;end if;
   a:=new.mentor_id; d:=case when new.weekday=0 then 7 else new.weekday end;
   m:=extract(epoch from new.starts_at)::int/60; n:=extract(epoch from new.ends_at)::int/60; svc:='mentoria';
 when 'essay_monitor_weekly_slots' then a:=new.monitor_id;d:=new.weekday;m:=new.minute;n:=m+30;svc:='redacao';
 when 'interactive_monitor_weekly_schedules' then
   if not new.is_active then return new;end if;
   a:=new.monitor_id;d:=new.weekday;m:=extract(epoch from new.starts_local)::int/60;n:=m+new.duration_minutes;svc:='interativa';
 end case;
 if svc<>'redacao' and exists(select 1 from public.essay_monitor_weekly_slots x where x.monitor_id=a and x.weekday=d and x.minute<n and x.minute+30>m) then raise exception 'Esta faixa coincide com sua disponibilidade de monitoria de redação.' using errcode='23P01';end if;
 if svc<>'mentoria' and exists(select 1 from public.mentorship_weekly_availability x where x.mentor_id=a and x.active and x.weekday=d%7 and extract(epoch from x.starts_at)/60<n and extract(epoch from x.ends_at)/60>m) then raise exception 'Esta faixa coincide com sua disponibilidade de mentoria.' using errcode='23P01';end if;
 if svc<>'interativa' and exists(select 1 from public.interactive_monitor_weekly_schedules x where x.monitor_id=a and x.is_active and x.weekday=d and extract(epoch from x.starts_local)/60<n and extract(epoch from x.starts_local)/60+x.duration_minutes>m) then raise exception 'Esta faixa coincide com sua monitoria interativa recorrente.' using errcode='23P01';end if;
 return new;
end $$;
drop trigger if exists rsa_unified_weekly_guard on public.interactive_monitor_weekly_schedules;
create trigger rsa_unified_weekly_guard before insert or update on public.interactive_monitor_weekly_schedules for each row execute function agenda_private.guard_weekly();
revoke all on all functions in schema agenda_private from public,anon,authenticated;
