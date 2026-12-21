-- Keep published recurring monitoria sessions available through the next two full months.
-- Preserve idempotent occurrence keys, submitted questions, credits and explicit meeting links.
begin;

create or replace function public.sync_interactive_monitoring_weekly_sessions()
returns void language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null then raise exception 'Acesso restrito.'; end if;
  -- Serialize sync operations, including calls made by multiple students.
  perform pg_catalog.pg_advisory_xact_lock(72604021);
  update public.interactive_monitoring_sessions s set status='cancelled',updated_at=now()
  where s.weekly_monitor_id is not null and s.status='scheduled' and s.starts_at>now()
    and not exists(select 1 from public.interactive_monitoring_questions q where q.session_id=s.id)
    and not exists(
      select 1 from public.interactive_monitor_weekly_schedules w
      join public.interactive_monitor_profiles m on m.profile_id=w.monitor_id and m.is_enabled
      join public.interactive_monitor_subjects a on a.monitor_id=w.monitor_id and a.subject_id=w.subject_id
      join public.private_lesson_subjects d on d.id=w.subject_id and d.is_active
      where w.monitor_id=s.weekly_monitor_id and w.subject_id=s.subject_id and w.is_active
        and ((s.occurrence_week+w.weekday::integer-1)+w.starts_local) at time zone 'America/Recife'>now()
    );
  insert into public.interactive_monitoring_sessions
    (title,description,starts_at,ends_at,status,created_by,weekly_monitor_id,occurrence_week,subject_id,subject_label,monitoring_area,meeting_url)
  select w.title,'Disciplina: '||d.name,dt.start_at,dt.start_at+make_interval(mins=>w.duration_minutes),
    'scheduled',w.monitor_id,w.monitor_id,dt.week_start,d.id,d.name,d.monitoring_area,w.meeting_url
  from public.interactive_monitor_weekly_schedules w
  join public.interactive_monitor_profiles m on m.profile_id=w.monitor_id and m.is_enabled
  join public.interactive_monitor_subjects a on a.monitor_id=w.monitor_id and a.subject_id=w.subject_id
  join public.private_lesson_subjects d on d.id=w.subject_id and d.is_active
  cross join generate_series(0,13) n(i)
  cross join lateral (
    select date_trunc('week',now() at time zone 'America/Recife')::date+n.i*7 as week_start,
      ((date_trunc('week',now() at time zone 'America/Recife')::date+n.i*7+w.weekday::integer-1)+w.starts_local)
      at time zone 'America/Recife' as start_at
  ) dt where w.is_active and dt.start_at>now()
  on conflict(weekly_monitor_id,subject_id,occurrence_week) do update
    set title=excluded.title,description=excluded.description,starts_at=excluded.starts_at,ends_at=excluded.ends_at,
        status='scheduled',subject_label=excluded.subject_label,monitoring_area=excluded.monitoring_area,
        meeting_url=case when public.interactive_monitoring_sessions.meeting_link_overridden
          then public.interactive_monitoring_sessions.meeting_url else excluded.meeting_url end,updated_at=now()
    where public.interactive_monitoring_sessions.status in ('scheduled','cancelled')
      and public.interactive_monitoring_sessions.starts_at>now()
      and not exists(select 1 from public.interactive_monitoring_questions q where q.session_id=public.interactive_monitoring_sessions.id)
      and (public.interactive_monitoring_sessions.title,public.interactive_monitoring_sessions.description,
           public.interactive_monitoring_sessions.starts_at,public.interactive_monitoring_sessions.ends_at,
           public.interactive_monitoring_sessions.status,public.interactive_monitoring_sessions.subject_label,
           public.interactive_monitoring_sessions.monitoring_area,
           public.interactive_monitoring_sessions.meeting_url)
       is distinct from (excluded.title,excluded.description,excluded.starts_at,excluded.ends_at,'scheduled',
           excluded.subject_label,excluded.monitoring_area,case when public.interactive_monitoring_sessions.meeting_link_overridden
           then public.interactive_monitoring_sessions.meeting_url else excluded.meeting_url end);
end; $$;

commit;
