-- Criar, editar e cancelar encontros pelo painel do mentor com prevenção de conflitos.
begin;

create or replace function public.mentor_create_session(
  target_enrollment_id uuid,
  target_start timestamptz,
  target_duration integer,
  target_meeting_url text default null,
  target_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare actor uuid := auth.uid(); mentor uuid; new_id uuid;
begin
  if actor is null then raise exception 'Faça login novamente.'; end if;
  select mentor_id into mentor from public.mentorship_enrollments
  where id=target_enrollment_id and status='active'
  for update;
  if not found or mentor is null then raise exception 'Matrícula sem mentor ativo.'; end if;
  if not public.is_admin() and mentor<>actor then raise exception 'Você não é o mentor desta matrícula.'; end if;
  if not public.is_admin() and not exists(select 1 from public.profiles where id=actor and role='mentor'::public.app_role) then
    raise exception 'Apenas mentores podem agendar encontros.';
  end if;
  if target_start is null or target_start<=now() or target_duration not between 15 and 240 then
    raise exception 'Confira a data futura e a duração entre 15 e 240 minutos.';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(mentor::text,8701));
  if exists(
    select 1 from public.mentorship_sessions s
    join public.mentorship_enrollments e on e.id=s.enrollment_id
    where e.mentor_id=mentor and s.status='scheduled'
      and tstzrange(s.scheduled_at,s.scheduled_at+make_interval(mins=>s.duration_minutes),'[)')
          && tstzrange(target_start,target_start+make_interval(mins=>target_duration),'[)')
  ) then raise exception 'Esse horário já está ocupado.'; end if;
  if exists(
    select 1 from public.mentorship_session_requests r
    where r.mentor_id=mentor and r.status='pending'
      and tstzrange(r.requested_at,r.requested_at+make_interval(mins=>r.duration_minutes),'[)')
          && tstzrange(target_start,target_start+make_interval(mins=>target_duration),'[)')
  ) then raise exception 'Há uma solicitação pendente nesse horário. Responda a ela antes de agendar outro encontro.'; end if;
  insert into public.mentorship_sessions(enrollment_id,scheduled_at,duration_minutes,meeting_url,notes,status,created_by)
  values(target_enrollment_id,target_start,target_duration,nullif(btrim(target_meeting_url),''),nullif(btrim(target_notes),''),'scheduled',actor)
  returning id into new_id;
  return new_id;
end;
$$;

create or replace function public.mentor_update_session(
  target_session_id uuid,
  target_start timestamptz,
  target_duration integer,
  target_meeting_url text default null,
  target_notes text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare actor uuid := auth.uid(); session_row public.mentorship_sessions%rowtype; mentor uuid;
begin
  if actor is null then raise exception 'Faça login novamente.'; end if;
  select s.* into session_row
  from public.mentorship_sessions s
  where s.id=target_session_id
  for update;
  if not found then raise exception 'Encontro não encontrado.'; end if;
  select e.mentor_id into mentor from public.mentorship_enrollments e where e.id=session_row.enrollment_id;
  if not public.is_admin() and mentor<>actor then raise exception 'Você não pode editar este encontro.'; end if;
  if not public.is_admin() and not exists(select 1 from public.profiles where id=actor and role='mentor'::public.app_role) then
    raise exception 'Apenas mentores podem editar encontros.';
  end if;
  if session_row.status<>'scheduled' then raise exception 'Somente encontros agendados podem ser editados.'; end if;
  if target_start is null or target_start<=now() or target_duration not between 15 and 240 then
    raise exception 'Confira a data futura e a duração entre 15 e 240 minutos.';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(mentor::text,8701));
  if exists(
    select 1 from public.mentorship_sessions s
    join public.mentorship_enrollments e on e.id=s.enrollment_id
    where e.mentor_id=mentor and s.status='scheduled' and s.id<>target_session_id
      and tstzrange(s.scheduled_at,s.scheduled_at+make_interval(mins=>s.duration_minutes),'[)')
          && tstzrange(target_start,target_start+make_interval(mins=>target_duration),'[)')
  ) then raise exception 'Esse horário já está ocupado.'; end if;
  if exists(
    select 1 from public.mentorship_session_requests r
    where r.mentor_id=mentor and r.status='pending'
      and tstzrange(r.requested_at,r.requested_at+make_interval(mins=>r.duration_minutes),'[)')
          && tstzrange(target_start,target_start+make_interval(mins=>target_duration),'[)')
  ) then raise exception 'Há uma solicitação pendente nesse horário.'; end if;
  update public.mentorship_sessions
  set scheduled_at=target_start,duration_minutes=target_duration,
      meeting_url=nullif(btrim(target_meeting_url),''),notes=nullif(btrim(target_notes),'')
  where id=target_session_id;
end;
$$;

create or replace function public.mentor_cancel_session(target_session_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare actor uuid := auth.uid(); mentor uuid;
begin
  if actor is null then raise exception 'Faça login novamente.'; end if;
  select e.mentor_id into mentor
  from public.mentorship_sessions s
  join public.mentorship_enrollments e on e.id=s.enrollment_id
  where s.id=target_session_id;
  if not found then raise exception 'Encontro não encontrado.'; end if;
  if not public.is_admin() and mentor<>actor then raise exception 'Você não pode cancelar este encontro.'; end if;
  if not public.is_admin() and not exists(select 1 from public.profiles where id=actor and role='mentor'::public.app_role) then
    raise exception 'Apenas mentores podem cancelar encontros.';
  end if;
  update public.mentorship_sessions set status='cancelled' where id=target_session_id and status='scheduled';
  if not found then raise exception 'Este encontro não está mais agendado.'; end if;
end;
$$;

revoke all on function public.mentor_create_session(uuid,timestamptz,integer,text,text) from public,anon;
revoke all on function public.mentor_update_session(uuid,timestamptz,integer,text,text) from public,anon;
revoke all on function public.mentor_cancel_session(uuid) from public,anon;
grant execute on function public.mentor_create_session(uuid,timestamptz,integer,text,text) to authenticated;
grant execute on function public.mentor_update_session(uuid,timestamptz,integer,text,text) to authenticated;
grant execute on function public.mentor_cancel_session(uuid) to authenticated;

commit;
