-- Reservas de mentoria com validação e prevenção de conflitos no banco.
begin;

create or replace function public.student_request_mentorship_session(
  target_enrollment_id uuid,
  requested_start timestamptz,
  student_message text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  mentor uuid;
  slot public.mentorship_weekly_availability%rowtype;
  local_start timestamp;
  weekday_number integer;
  start_minutes integer;
  window_start integer;
  window_end integer;
  duration integer;
  new_request uuid;
begin
  if actor is null then raise exception 'Faça login para solicitar um encontro.'; end if;
  select e.mentor_id into mentor
  from public.mentorship_enrollments e
  where e.id = target_enrollment_id
    and e.student_id = actor
    and e.status = 'active'
  for update;
  if not found or mentor is null then
    raise exception 'Sua matrícula não possui um mentor ativo vinculado.';
  end if;
  if requested_start is null or requested_start <= now() then
    raise exception 'Escolha um horário futuro.';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(mentor::text, 8701));

  local_start := requested_start at time zone 'America/Recife';
  weekday_number := extract(dow from local_start)::integer;
  start_minutes := extract(hour from local_start)::integer * 60 + extract(minute from local_start)::integer;

  select * into slot
  from public.mentorship_weekly_availability a
  where a.mentor_id = mentor
    and a.weekday = weekday_number
    and a.active = true
    and start_minutes >= extract(hour from a.starts_at)::integer * 60 + extract(minute from a.starts_at)::integer
    and start_minutes + a.slot_minutes <= extract(hour from a.ends_at)::integer * 60 + extract(minute from a.ends_at)::integer
    and mod(
      start_minutes - (extract(hour from a.starts_at)::integer * 60 + extract(minute from a.starts_at)::integer),
      a.slot_minutes
    ) = 0
  limit 1;
  if not found then raise exception 'Esse horário não está disponível na agenda semanal do mentor.'; end if;
  duration := slot.slot_minutes;

  if exists (
    select 1
    from public.mentorship_sessions s
    join public.mentorship_enrollments e on e.id = s.enrollment_id
    where e.mentor_id = mentor
      and s.status = 'scheduled'
      and tstzrange(s.scheduled_at, s.scheduled_at + make_interval(mins => s.duration_minutes), '[)')
          && tstzrange(requested_start, requested_start + make_interval(mins => duration), '[)')
  ) then raise exception 'Esse horário já está ocupado.'; end if;

  if exists (
    select 1 from public.mentorship_session_requests r
    where r.mentor_id = mentor
      and r.status = 'pending'
      and tstzrange(r.requested_at, r.requested_at + make_interval(mins => r.duration_minutes), '[)')
          && tstzrange(requested_start, requested_start + make_interval(mins => duration), '[)')
  ) then raise exception 'Esse horário já possui uma solicitação pendente.'; end if;

  insert into public.mentorship_session_requests(
    enrollment_id, mentor_id, student_id, requested_at, duration_minutes, status, student_note
  ) values (
    target_enrollment_id, mentor, actor, requested_start, duration, 'pending',
    left(nullif(btrim(student_message), ''), 1000)
  ) returning id into new_request;

  return new_request;
end;
$$;

create or replace function public.mentor_respond_mentorship_session_request(
  target_request_id uuid,
  decision text,
  mentor_message text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  req public.mentorship_session_requests%rowtype;
  new_session uuid;
begin
  if actor is null then raise exception 'Faça login novamente.'; end if;
  if decision not in ('approved','rejected') then raise exception 'Resposta inválida.'; end if;

  select * into req
  from public.mentorship_session_requests
  where id = target_request_id
  for update;
  if not found then raise exception 'Solicitação não encontrada.'; end if;
  if not public.is_admin() and req.mentor_id <> actor then
    raise exception 'Você não tem permissão para responder a esta solicitação.';
  end if;
  if not public.is_admin() and not exists (
    select 1 from public.profiles p where p.id = actor and p.role = 'mentor'::public.app_role
  ) then raise exception 'Apenas o mentor responsável pode responder.'; end if;
  if req.status <> 'pending' then raise exception 'Esta solicitação já foi respondida.'; end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(req.mentor_id::text, 8701));

  if decision = 'rejected' then
    update public.mentorship_session_requests
    set status = 'rejected', mentor_note = left(nullif(btrim(mentor_message), ''), 2000)
    where id = req.id;
    return null;
  end if;

  if exists (
    select 1
    from public.mentorship_sessions s
    join public.mentorship_enrollments e on e.id = s.enrollment_id
    where e.mentor_id = req.mentor_id
      and s.status = 'scheduled'
      and tstzrange(s.scheduled_at, s.scheduled_at + make_interval(mins => s.duration_minutes), '[)')
          && tstzrange(req.requested_at, req.requested_at + make_interval(mins => req.duration_minutes), '[)')
  ) then raise exception 'Esse horário já foi ocupado por outro encontro.'; end if;

  insert into public.mentorship_sessions(
    enrollment_id, scheduled_at, duration_minutes, notes, status, created_by
  ) values (
    req.enrollment_id, req.requested_at, req.duration_minutes,
    coalesce(left(nullif(btrim(mentor_message), ''), 2000), req.student_note),
    'scheduled', actor
  ) returning id into new_session;

  update public.mentorship_session_requests
  set status = 'approved', mentor_note = left(nullif(btrim(mentor_message), ''), 2000),
      session_id = new_session
  where id = req.id;

  return new_session;
end;
$$;

revoke all on function public.student_request_mentorship_session(uuid,timestamptz,text) from public, anon;
revoke all on function public.mentor_respond_mentorship_session_request(uuid,text,text) from public, anon;
grant execute on function public.student_request_mentorship_session(uuid,timestamptz,text) to authenticated;
grant execute on function public.mentor_respond_mentorship_session_request(uuid,text,text) to authenticated;

commit;
