begin;

-- Reuse the existing discipline catalog and wallet; separate sessions into four areas.
alter table public.private_lesson_subjects add column if not exists monitoring_area text;
alter table public.private_lesson_subjects drop constraint if exists private_lesson_subjects_monitoring_area_check;
alter table public.private_lesson_subjects add constraint private_lesson_subjects_monitoring_area_check
  check (monitoring_area is null or monitoring_area in ('matematica','humanas','natureza','portugues'));

-- Map common course names without assigning ambiguous disciplines by guesswork.
update public.private_lesson_subjects d set monitoring_area=case
  when normalized.name in ('matematica','matematica e suas tecnologias','raciocinio logico','raciocinio logico matematico','estatistica') then 'matematica'
  when normalized.name in ('humanas','ciencias humanas','ciencias humanas e suas tecnologias','historia','geografia','filosofia','sociologia') then 'humanas'
  when normalized.name in ('natureza','ciencias da natureza','ciencias da natureza e suas tecnologias','biologia','fisica','quimica','ciencias') then 'natureza'
  when normalized.name in ('portugues','lingua portuguesa','portugues e linguagens','linguagens','linguagens e suas tecnologias','linguagens codigos e suas tecnologias','gramatica','literatura','interpretacao de texto') then 'portugues'
  else null end
from (select id, btrim(regexp_replace(translate(lower(btrim(name)),
  'áàâãäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc'),'[^[:alnum:]]+',' ','g')) as name
  from public.private_lesson_subjects) normalized
where normalized.id=d.id and d.monitoring_area is null;

-- Ensure the four modules can be configured even with an empty catalog. Existing
-- active disciplines mapped to an area take precedence; disabled entries stay disabled.
insert into public.private_lesson_subjects(name,monitoring_area,is_active)
select a.name,a.code,true
from (values ('Matemática','matematica'),('Humanas','humanas'),('Natureza','natureza'),('Português','portugues')) a(name,code)
where not exists(select 1 from public.private_lesson_subjects d where d.monitoring_area=a.code and d.is_active)
on conflict do nothing;

alter table public.interactive_monitoring_sessions
  add column if not exists subject_id uuid references public.private_lesson_subjects(id) on delete restrict,
  add column if not exists monitoring_area text,
  add column if not exists subject_label text,
  add column if not exists meeting_url text,
  add column if not exists recording_url text,
  add column if not exists material_url text,
  add column if not exists meeting_link_overridden boolean not null default false;
alter table public.interactive_monitoring_sessions drop constraint if exists interactive_session_area_check;
alter table public.interactive_monitoring_sessions add constraint interactive_session_area_check
  check(monitoring_area is null or monitoring_area in ('matematica','humanas','natureza','portugues'));
alter table public.interactive_monitoring_sessions drop constraint if exists interactive_session_links_check;
alter table public.interactive_monitoring_sessions add constraint interactive_session_links_check check (
  (meeting_url is null or (length(meeting_url)<=1500 and meeting_url ~ '^https://[^[:space:]]+$')) and
  (recording_url is null or (length(recording_url)<=1500 and recording_url ~ '^https://[^[:space:]]+$')) and
  (material_url is null or (length(material_url)<=1500 and material_url ~ '^https://[^[:space:]]+$'))
);

-- Preserve the original question/session IDs and any credits already spent.
-- Old automatic occurrences carry the discipline name in their description.
update public.interactive_monitoring_sessions s
set subject_id=d.id,subject_label=d.name,monitoring_area=d.monitoring_area
from public.private_lesson_subjects d
where s.subject_id is null and s.weekly_monitor_id is not null
  and s.description='Disciplina: '||d.name;
-- If the name was changed, only recover a match when the active rule agrees on time and title.
update public.interactive_monitoring_sessions s
set subject_id=w.subject_id,subject_label=d.name,monitoring_area=d.monitoring_area
from public.interactive_monitor_weekly_schedules w
join public.private_lesson_subjects d on d.id=w.subject_id
where s.subject_id is null and s.weekly_monitor_id=w.monitor_id and s.occurrence_week is not null
  and s.title=w.title
  and s.starts_at=((s.occurrence_week+w.weekday::integer-1)+w.starts_local) at time zone 'America/Recife';

-- Previously monitor_id was the primary key, so saving a different discipline
-- overwrote the prior agenda. The new key keeps an independent rule per discipline.
alter table public.interactive_monitor_weekly_schedules
  add column if not exists meeting_url text;
alter table public.interactive_monitor_weekly_schedules drop constraint if exists interactive_weekly_meeting_url_check;
alter table public.interactive_monitor_weekly_schedules add constraint interactive_weekly_meeting_url_check
  check(meeting_url is null or (length(meeting_url)<=1500 and meeting_url ~ '^https://[^[:space:]]+$'));
alter table public.interactive_monitor_weekly_schedules drop constraint if exists interactive_monitor_weekly_schedules_pkey;
alter table public.interactive_monitor_weekly_schedules add constraint interactive_monitor_weekly_schedules_pkey primary key(monitor_id,subject_id);
drop index if exists public.interactive_session_weekly_occurrence_idx;
create unique index if not exists interactive_session_subject_week_idx
  on public.interactive_monitoring_sessions(weekly_monitor_id,subject_id,occurrence_week);
create index if not exists interactive_session_area_date_idx
  on public.interactive_monitoring_sessions(monitoring_area,status,starts_at);

-- Avoid a profiles/session RLS recursion when reading the completed library.
create or replace function public.is_interactive_student()
returns boolean language sql stable security definer set search_path='' as $$
  select auth.uid() is not null and exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='student');
$$;
revoke all on function public.is_interactive_student() from public,anon;
grant execute on function public.is_interactive_student() to authenticated;

-- Students can see the completed sessions in their recording/library section.
drop policy if exists interactive_sessions_read on public.interactive_monitoring_sessions;
create policy interactive_sessions_read on public.interactive_monitoring_sessions
for select to authenticated using (
  status='scheduled'
  or (status='completed' and public.is_interactive_student())
  or created_by=auth.uid() or public.is_admin()
);

-- Synchronize current and next two weeks; changes to time, discipline and
-- recurrence never move an occurrence which already has student submissions.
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
  cross join generate_series(0,2) n(i)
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

create or replace function public.save_interactive_module_schedule(
  target_id uuid,discipline_id uuid,day_of_week integer,local_time time,minutes integer,
  session_title text,enabled boolean,link_url text)
returns void language plpgsql security definer set search_path='' as $$
declare safe_url text:=nullif(btrim(coalesce(link_url,'')),'');
begin
  if auth.uid() is null or (auth.uid()<>target_id and not coalesce(public.is_admin(),false)) then raise exception 'Acesso restrito.'; end if;
  if not exists(select 1 from public.interactive_monitor_profiles m
    join public.interactive_monitor_subjects a on a.monitor_id=m.profile_id
    join public.private_lesson_subjects d on d.id=a.subject_id and d.is_active and d.monitoring_area is not null
    where m.profile_id=target_id and m.is_enabled and a.subject_id=discipline_id) then
    raise exception 'Monitor ou disciplina sem área habilitada.';
  end if;
  if day_of_week is null or day_of_week not between 1 and 7 or local_time is null
    or minutes is null or minutes not between 15 and 240 or local_time::interval+make_interval(mins=>minutes)>interval '24 hours' or session_title is null
    or length(btrim(session_title)) not between 3 and 140 then raise exception 'Agenda inválida.'; end if;
  if safe_url is not null and (length(safe_url)>1500 or safe_url !~ '^https://[^[:space:]]+$') then raise exception 'Informe um link HTTPS válido.'; end if;
  perform pg_catalog.pg_advisory_xact_lock(72604021);
  if coalesce(enabled,false) and exists(
    select 1 from public.interactive_monitor_weekly_schedules w
    where w.monitor_id=target_id and w.subject_id<>discipline_id and w.is_active
      and exists(select 1 from public.interactive_monitor_subjects a where a.monitor_id=w.monitor_id and a.subject_id=w.subject_id)
      and w.weekday=day_of_week
      and w.starts_local::interval<local_time::interval+make_interval(mins=>minutes)
      and local_time::interval<w.starts_local::interval+make_interval(mins=>w.duration_minutes)
  ) then raise exception 'Há outra disciplina do monitor neste horário.'; end if;
  insert into public.interactive_monitor_weekly_schedules(monitor_id,subject_id,weekday,starts_local,duration_minutes,title,is_active,meeting_url)
    values(target_id,discipline_id,day_of_week,local_time,minutes,btrim(session_title),coalesce(enabled,false),safe_url)
    on conflict(monitor_id,subject_id) do update set weekday=excluded.weekday,starts_local=excluded.starts_local,
      duration_minutes=excluded.duration_minutes,title=excluded.title,is_active=excluded.is_active,meeting_url=excluded.meeting_url,updated_at=now();
  perform public.sync_interactive_monitoring_weekly_sessions();
end; $$;

-- Compatibility for the old interface until the new production build goes live.
create or replace function public.save_interactive_monitor_weekly_schedule(target_id uuid,discipline_id uuid,day_of_week integer,local_time time,minutes integer,session_title text,enabled boolean)
returns void language plpgsql security definer set search_path='' as $$
declare existing_url text;
begin
  select w.meeting_url into existing_url from public.interactive_monitor_weekly_schedules w where w.monitor_id=target_id and w.subject_id=discipline_id;
  perform public.save_interactive_module_schedule(target_id,discipline_id,day_of_week,local_time,minutes,session_title,enabled,existing_url);
end; $$;

create or replace function public.set_interactive_subject_area(discipline_id uuid,area_code text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or not coalesce(public.is_admin(),false) then raise exception 'Acesso administrativo necessário.'; end if;
  if area_code is null or area_code not in ('matematica','humanas','natureza','portugues') then raise exception 'Área inválida.'; end if;
  perform pg_catalog.pg_advisory_xact_lock(72604021);
  update public.private_lesson_subjects set monitoring_area=area_code where id=discipline_id;
  if not found then raise exception 'Disciplina não encontrada.'; end if;
  -- Apply explicit classification to previously unclassified records, preserving
  -- other historical area labels; future unbooked sessions are updated by sync.
  update public.interactive_monitoring_sessions set monitoring_area=area_code,updated_at=now()
    where subject_id=discipline_id and monitoring_area is null;
  perform public.sync_interactive_monitoring_weekly_sessions();
end; $$;

create or replace function public.create_interactive_module_session(
  discipline_id uuid,session_title text,session_description text,session_start timestamptz,session_end timestamptz,link_url text)
returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); subject_row public.private_lesson_subjects%rowtype; result_id uuid; safe_url text:=nullif(btrim(coalesce(link_url,'')),'');
begin
  if actor is null then raise exception 'Acesso restrito.'; end if;
  select d.* into subject_row from public.private_lesson_subjects d
    join public.interactive_monitor_subjects a on a.subject_id=d.id
    join public.interactive_monitor_profiles m on m.profile_id=a.monitor_id and m.is_enabled
    where a.monitor_id=actor and d.id=discipline_id and d.is_active and d.monitoring_area is not null;
  if not found then raise exception 'Disciplina não habilitada para este monitor.'; end if;
  if session_title is null or length(btrim(session_title)) not between 3 and 140 or length(coalesce(session_description,''))>2000
    or session_start is null or session_end is null or session_start<=now() or session_end<=session_start then raise exception 'Sessão inválida.'; end if;
  if safe_url is not null and (length(safe_url)>1500 or safe_url !~ '^https://[^[:space:]]+$') then raise exception 'Informe um link HTTPS válido.'; end if;
  perform pg_catalog.pg_advisory_xact_lock(72604021);
  if exists(select 1 from public.interactive_monitoring_sessions s where s.created_by=actor and s.status='scheduled'
    and s.starts_at<session_end and s.ends_at>session_start) then raise exception 'Você já tem uma sessão neste horário.'; end if;
  insert into public.interactive_monitoring_sessions(title,description,starts_at,ends_at,created_by,subject_id,subject_label,monitoring_area,meeting_url)
  values(btrim(session_title),nullif(btrim(coalesce(session_description,'')),''),session_start,session_end,actor,subject_row.id,subject_row.name,subject_row.monitoring_area,safe_url)
  returning id into result_id;
  return result_id;
end; $$;

-- Session owner can attach links; only legacy unclassified, non-recurring
-- sessions may be assigned to an area retroactively. A classified session's
-- discipline is fixed so paid questions cannot silently move elsewhere.
create or replace function public.update_interactive_module_session(
  target_session uuid,discipline_id uuid,live_url text,replay_url text,resource_url text)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); session_row public.interactive_monitoring_sessions%rowtype;
subject_row public.private_lesson_subjects%rowtype;
live_link text:=nullif(btrim(coalesce(live_url,'')),''); replay_link text:=nullif(btrim(coalesce(replay_url,'')),'');
resource_link text:=nullif(btrim(coalesce(resource_url,'')),'');
begin
  if actor is null or not exists(select 1 from public.interactive_monitor_profiles m where m.profile_id=actor and m.is_enabled) then raise exception 'Monitor não habilitado.'; end if;
  perform pg_catalog.pg_advisory_xact_lock(72604021);
  select * into session_row from public.interactive_monitoring_sessions where id=target_session for update;
  if not found or session_row.created_by<>actor or session_row.status='cancelled' then raise exception 'Sessão inválida.'; end if;
  if session_row.subject_id is not null and discipline_id is distinct from session_row.subject_id then raise exception 'A disciplina da sessão não pode ser alterada.'; end if;
  if discipline_id is not null and session_row.subject_id is null then
    select d.* into subject_row from public.private_lesson_subjects d join public.interactive_monitor_subjects a on a.subject_id=d.id
      where a.monitor_id=actor and d.id=discipline_id and d.is_active and d.monitoring_area is not null;
    if not found then raise exception 'Disciplina sem acesso ou área.'; end if;
  elsif session_row.subject_id is not null then
    select d.* into subject_row from public.private_lesson_subjects d where d.id=session_row.subject_id;
  end if;
  if exists(select 1 from unnest(array[live_link,replay_link,resource_link]) u(link)
    where link is not null and (length(link)>1500 or link !~ '^https://[^[:space:]]+$')) then raise exception 'Use links HTTPS válidos.'; end if;
  update public.interactive_monitoring_sessions set
    subject_id=coalesce(session_row.subject_id,discipline_id),subject_label=coalesce(session_row.subject_label,subject_row.name),
    monitoring_area=coalesce(session_row.monitoring_area,subject_row.monitoring_area),
    meeting_url=live_link,meeting_link_overridden=(session_row.meeting_link_overridden or live_link is distinct from session_row.meeting_url),
    recording_url=replay_link,material_url=resource_link,updated_at=now()
  where id=target_session;
end; $$;

-- Keep the existing answer and completion operations intact. Only module
-- creation and metadata edits go through the authenticated RPCs above.
revoke all on function public.save_interactive_module_schedule(uuid,uuid,integer,time,integer,text,boolean,text) from public,anon;
revoke all on function public.set_interactive_subject_area(uuid,text) from public,anon;
revoke all on function public.create_interactive_module_session(uuid,text,text,timestamptz,timestamptz,text) from public,anon;
revoke all on function public.update_interactive_module_session(uuid,uuid,text,text,text) from public,anon;
grant execute on function public.save_interactive_module_schedule(uuid,uuid,integer,time,integer,text,boolean,text) to authenticated;
grant execute on function public.set_interactive_subject_area(uuid,text) to authenticated;
grant execute on function public.create_interactive_module_session(uuid,text,text,timestamptz,timestamptz,text) to authenticated;
grant execute on function public.update_interactive_module_session(uuid,uuid,text,text,text) to authenticated;

-- Avoid browser-side changes to subjects, links, and the schedule identity.
-- Preserve the old session-completion server action, and old inserts without
-- module metadata while the previous app version is live.
revoke update on public.interactive_monitoring_sessions from authenticated;
grant update(status,updated_at) on public.interactive_monitoring_sessions to authenticated;
drop policy if exists interactive_sessions_insert_monitor on public.interactive_monitoring_sessions;
create policy interactive_sessions_insert_monitor on public.interactive_monitoring_sessions
for insert to authenticated with check (
  created_by=auth.uid() and weekly_monitor_id is null and occurrence_week is null
  and subject_id is null and monitoring_area is null and subject_label is null
  and meeting_url is null and recording_url is null and material_url is null and not meeting_link_overridden
  and (exists(select 1 from public.interactive_monitor_profiles m where m.profile_id=auth.uid() and m.is_enabled)
    or exists(select 1 from public.profiles p join public.corrector_profiles c on c.profile_id=p.id where p.id=auth.uid() and p.role='corrector'))
);
commit;
