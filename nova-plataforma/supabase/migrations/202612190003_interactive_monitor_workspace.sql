begin;

-- Independent monitor access; reuse the active discipline catalog, not teacher access.
create table if not exists public.interactive_monitor_profiles (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  is_enabled boolean not null default false,
  updated_at timestamptz not null default now()
);
create table if not exists public.interactive_monitor_subjects (
  monitor_id uuid not null references public.interactive_monitor_profiles(profile_id) on delete cascade,
  subject_id uuid not null references public.private_lesson_subjects(id) on delete restrict,
  primary key(monitor_id,subject_id)
);
create table if not exists public.interactive_monitor_weekly_schedules (
  monitor_id uuid primary key references public.interactive_monitor_profiles(profile_id) on delete cascade,
  subject_id uuid not null references public.private_lesson_subjects(id) on delete restrict,
  weekday smallint not null check(weekday between 1 and 7),
  starts_local time not null,
  duration_minutes integer not null check(duration_minutes between 15 and 240),
  title text not null check(length(btrim(title)) between 3 and 140),
  is_active boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table public.interactive_monitor_profiles enable row level security;
alter table public.interactive_monitor_subjects enable row level security;
alter table public.interactive_monitor_weekly_schedules enable row level security;
drop policy if exists monitor_profiles_read on public.interactive_monitor_profiles;
create policy monitor_profiles_read on public.interactive_monitor_profiles for select to authenticated
using(profile_id=auth.uid() or public.is_admin());
drop policy if exists monitor_subjects_read on public.interactive_monitor_subjects;
create policy monitor_subjects_read on public.interactive_monitor_subjects for select to authenticated
using(monitor_id=auth.uid() or public.is_admin());
drop policy if exists monitor_weekly_read on public.interactive_monitor_weekly_schedules;
create policy monitor_weekly_read on public.interactive_monitor_weekly_schedules for select to authenticated
using(monitor_id=auth.uid() or public.is_admin());
grant select on public.interactive_monitor_profiles, public.interactive_monitor_subjects, public.interactive_monitor_weekly_schedules to authenticated;

alter table public.interactive_monitoring_sessions add column if not exists weekly_monitor_id uuid references public.interactive_monitor_profiles(profile_id) on delete restrict;
alter table public.interactive_monitoring_sessions add column if not exists occurrence_week date;
create unique index if not exists interactive_session_weekly_occurrence_idx
  on public.interactive_monitoring_sessions(weekly_monitor_id,occurrence_week);

create or replace function public.sync_interactive_monitoring_weekly_sessions()
returns void language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null then raise exception 'Acesso restrito.'; end if;
  -- Cancel unbooked future occurrences of disabled monitors/rules. Keep submitted questions intact.
  update public.interactive_monitoring_sessions s set status='cancelled', updated_at=now()
    where s.weekly_monitor_id is not null and s.status='scheduled' and s.starts_at>now()
      and not exists (select 1 from public.interactive_monitoring_questions q where q.session_id=s.id)
      and not exists (
        select 1 from public.interactive_monitor_weekly_schedules w
        join public.interactive_monitor_profiles m on m.profile_id=w.monitor_id and m.is_enabled
        join public.interactive_monitor_subjects a on a.monitor_id=w.monitor_id and a.subject_id=w.subject_id
        join public.private_lesson_subjects d on d.id=w.subject_id and d.is_active
        where w.monitor_id=s.weekly_monitor_id and w.is_active
          and ((s.occurrence_week+w.weekday::integer-1)+w.starts_local) at time zone 'America/Recife' > now()
      );
  -- Materialize the current and next two weeks, without duplicating occurrences.
  insert into public.interactive_monitoring_sessions
    (title,description,starts_at,ends_at,status,created_by,weekly_monitor_id,occurrence_week)
  select w.title, 'Disciplina: ' || d.name, dt.start_at,
         dt.start_at + make_interval(mins=>w.duration_minutes), 'scheduled', w.monitor_id,w.monitor_id,dt.week_start
  from public.interactive_monitor_weekly_schedules w
  join public.interactive_monitor_profiles m on m.profile_id=w.monitor_id and m.is_enabled
  join public.interactive_monitor_subjects a on a.monitor_id=w.monitor_id and a.subject_id=w.subject_id
  join public.private_lesson_subjects d on d.id=w.subject_id and d.is_active
  cross join generate_series(0,2) as n(i)
  cross join lateral (
    select (date_trunc('week',now() at time zone 'America/Recife')::date+n.i*7) as week_start,
      ((date_trunc('week',now() at time zone 'America/Recife')::date+n.i*7+w.weekday::integer-1)+w.starts_local)
        at time zone 'America/Recife' as start_at
  ) dt
  where w.is_active and dt.start_at>now()
  on conflict (weekly_monitor_id,occurrence_week) do update
    set title=excluded.title,description=excluded.description,starts_at=excluded.starts_at,
        ends_at=excluded.ends_at,status='scheduled',updated_at=now()
    where public.interactive_monitoring_sessions.status in ('scheduled','cancelled')
      and public.interactive_monitoring_sessions.starts_at>now()
      and not exists (select 1 from public.interactive_monitoring_questions q where q.session_id=public.interactive_monitoring_sessions.id)
      and (public.interactive_monitoring_sessions.title,public.interactive_monitoring_sessions.description,
           public.interactive_monitoring_sessions.starts_at,public.interactive_monitoring_sessions.ends_at,public.interactive_monitoring_sessions.status)
          is distinct from (excluded.title,excluded.description,excluded.starts_at,excluded.ends_at,'scheduled');
end; $$;
revoke all on function public.sync_interactive_monitoring_weekly_sessions() from public,anon;
grant execute on function public.sync_interactive_monitoring_weekly_sessions() to authenticated;

create or replace function public.set_interactive_monitor_access(target_id uuid, enabled boolean, subject_ids uuid[])
returns void language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or not coalesce(public.is_admin(),false) then raise exception 'Acesso administrativo necessário.'; end if;
  if not exists(select 1 from public.profiles where id=target_id) then raise exception 'Conta inválida.'; end if;
  if enabled and coalesce(cardinality(subject_ids),0)=0 then raise exception 'Selecione ao menos uma disciplina.'; end if;
  if exists(select 1 from unnest(coalesce(subject_ids,array[]::uuid[])) s(id)
    where not exists(select 1 from public.private_lesson_subjects d where d.id=s.id and d.is_active)) then
    raise exception 'Disciplina inválida.';
  end if;
  if not enabled and exists(select 1 from public.interactive_monitoring_sessions s join public.interactive_monitoring_questions q on q.session_id=s.id where s.created_by=target_id and s.status='scheduled' and s.starts_at>now()) then
    raise exception 'Existem sessões futuras com perguntas de alunos. Conclua os atendimentos antes de desativar.';
  end if;
  insert into public.interactive_monitor_profiles(profile_id,is_enabled) values(target_id,enabled)
    on conflict(profile_id) do update set is_enabled=excluded.is_enabled,updated_at=now();
  delete from public.interactive_monitor_subjects where monitor_id=target_id;
  insert into public.interactive_monitor_subjects(monitor_id,subject_id)
    select target_id,id from (select distinct unnest(coalesce(subject_ids,array[]::uuid[])) as id) x;
  perform public.sync_interactive_monitoring_weekly_sessions();
end; $$;
revoke all on function public.set_interactive_monitor_access(uuid,boolean,uuid[]) from public,anon;
grant execute on function public.set_interactive_monitor_access(uuid,boolean,uuid[]) to authenticated;

create or replace function public.save_interactive_monitor_weekly_schedule(target_id uuid, discipline_id uuid, day_of_week integer, local_time time, minutes integer, session_title text, enabled boolean)
returns void language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or (auth.uid()<>target_id and not public.is_admin()) then raise exception 'Acesso restrito.'; end if;
  if not exists(select 1 from public.interactive_monitor_profiles m
    join public.interactive_monitor_subjects a on a.monitor_id=m.profile_id
    join public.private_lesson_subjects d on d.id=a.subject_id and d.is_active
    where m.profile_id=target_id and m.is_enabled and a.subject_id=discipline_id) then
    raise exception 'Monitor ou disciplina não habilitados.';
  end if;
  insert into public.interactive_monitor_weekly_schedules(monitor_id,subject_id,weekday,starts_local,duration_minutes,title,is_active)
    values(target_id,discipline_id,day_of_week,local_time,minutes,btrim(session_title),enabled)
    on conflict(monitor_id) do update set subject_id=excluded.subject_id,weekday=excluded.weekday,
      starts_local=excluded.starts_local,duration_minutes=excluded.duration_minutes,title=excluded.title,
      is_active=excluded.is_active,updated_at=now();
  perform public.sync_interactive_monitoring_weekly_sessions();
end; $$;
revoke all on function public.save_interactive_monitor_weekly_schedule(uuid,uuid,integer,time,integer,text,boolean) from public,anon;
grant execute on function public.save_interactive_monitor_weekly_schedule(uuid,uuid,integer,time,integer,text,boolean) to authenticated;

-- Preserve the old corrector workflow; enable independent monitors to publish sessions.
drop policy if exists interactive_sessions_insert_monitor on public.interactive_monitoring_sessions;
create policy interactive_sessions_insert_monitor on public.interactive_monitoring_sessions
for insert to authenticated with check (
 created_by=auth.uid() and weekly_monitor_id is null and occurrence_week is null and
 (exists(select 1 from public.interactive_monitor_profiles m where m.profile_id=auth.uid() and m.is_enabled)
 or exists(select 1 from public.profiles p join public.corrector_profiles c on c.profile_id=p.id
 where p.id=auth.uid() and p.role='corrector'::public.app_role))
);
commit;
