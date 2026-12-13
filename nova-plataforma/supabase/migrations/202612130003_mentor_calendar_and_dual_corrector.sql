-- Mentores também podem atuar como corretores na mesma conta.
-- Disponibilidade semanal recorrente e solicitações de encontros da mentoria.

begin;

-- A capacidade de corrigir redações passa a ser representada por corrector_profiles,
-- sem obrigar uma conta com role=mentor a perder esse papel.
create or replace function public.is_corrector_account(target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.corrector_profiles cp
    join public.profiles p on p.id = cp.profile_id
    where cp.profile_id = target_user_id
      and p.role in ('corrector'::public.app_role, 'mentor'::public.app_role)
  );
$$;

create or replace function public.is_public_corrector(target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.corrector_profiles cp
    join public.profiles p on p.id = cp.profile_id
    where cp.profile_id = target_user_id
      and cp.is_available = true
      and p.role in ('corrector'::public.app_role, 'mentor'::public.app_role)
  );
$$;

-- O aluno pode escolher qualquer perfil de corretor ativo, inclusive mentor.
drop policy if exists essay_assignments_student_choose on public.essay_assignments;
create policy essay_assignments_student_choose
on public.essay_assignments for insert to authenticated
with check (
  public.is_essay_owner(essay_id)
  and status = 'active'::public.assignment_status
  and exists (
    select 1 from public.essays e
    where e.id = essay_id and e.status = 'submitted'::public.essay_status
  )
  and public.is_public_corrector(corrector_id)
);

create or replace function public.admin_set_corrector_access(
  target_user_id uuid,
  should_enable boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare current_role public.app_role;
begin
  if not public.is_admin() then
    raise exception 'Apenas administradores podem habilitar corretores.';
  end if;

  select role into current_role
  from public.profiles
  where id = target_user_id
  for update;

  if not found then
    raise exception 'Perfil não encontrado.';
  end if;

  if should_enable then
    if current_role not in (
      'student'::public.app_role,
      'corrector'::public.app_role,
      'mentor'::public.app_role
    ) then
      raise exception 'Somente alunos ou mentores podem atuar como corretores.';
    end if;

    if current_role = 'student'::public.app_role then
      update public.profiles set role = 'corrector'::public.app_role
      where id = target_user_id;
    end if;

    insert into public.corrector_profiles(profile_id, is_available)
    values (target_user_id, true)
    on conflict (profile_id) do update set is_available = true;
  else
    update public.corrector_profiles
    set is_available = false
    where profile_id = target_user_id;

    if current_role = 'corrector'::public.app_role then
      update public.profiles set role = 'student'::public.app_role
      where id = target_user_id;
    end if;
    -- Contas mentor permanecem mentor; apenas a atuação como corretor é desativada.
  end if;
end;
$$;

revoke all on function public.is_corrector_account(uuid) from public, anon;
revoke all on function public.is_public_corrector(uuid) from public, anon;
revoke all on function public.admin_set_corrector_access(uuid, boolean) from public, anon;
grant execute on function public.is_corrector_account(uuid) to authenticated;
grant execute on function public.is_public_corrector(uuid) to authenticated;
grant execute on function public.admin_set_corrector_access(uuid, boolean) to authenticated;

-- A agenda de mentoria é recorrente: um registro representa uma faixa semanal.
create table if not exists public.mentorship_weekly_availability (
  id uuid primary key default gen_random_uuid(),
  mentor_id uuid not null references public.profiles(id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  starts_at time not null,
  ends_at time not null,
  slot_minutes integer not null default 30 check (slot_minutes in (30, 45, 60, 90, 120)),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at),
  unique (mentor_id, weekday, starts_at, ends_at)
);
create index if not exists mentorship_weekly_availability_mentor_idx
  on public.mentorship_weekly_availability(mentor_id, weekday, active);

create table if not exists public.mentorship_session_requests (
  id uuid primary key default gen_random_uuid(),
  enrollment_id uuid not null references public.mentorship_enrollments(id) on delete cascade,
  mentor_id uuid not null references public.profiles(id) on delete restrict,
  student_id uuid not null references public.profiles(id) on delete restrict,
  requested_at timestamptz not null,
  duration_minutes integer not null default 30 check (duration_minutes between 15 and 240),
  status text not null default 'pending'
    check (status in ('pending','approved','rejected','cancelled')),
  student_note text,
  mentor_note text,
  session_id uuid references public.mentorship_sessions(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists mentorship_session_requests_mentor_idx
  on public.mentorship_session_requests(mentor_id, status, requested_at);
create index if not exists mentorship_session_requests_student_idx
  on public.mentorship_session_requests(student_id, status, requested_at);

alter table public.mentorship_weekly_availability enable row level security;
alter table public.mentorship_session_requests enable row level security;

drop policy if exists mentorship_weekly_availability_read on public.mentorship_weekly_availability;
create policy mentorship_weekly_availability_read
on public.mentorship_weekly_availability for select to authenticated
using (
  mentor_id = (select auth.uid())
  or public.is_admin()
  or exists (
    select 1 from public.mentorship_enrollments e
    where e.mentor_id = mentorship_weekly_availability.mentor_id
      and e.student_id = (select auth.uid())
      and e.status = 'active'
  )
);

drop policy if exists mentorship_weekly_availability_manage on public.mentorship_weekly_availability;
create policy mentorship_weekly_availability_manage
on public.mentorship_weekly_availability for all to authenticated
using (
  mentor_id = (select auth.uid())
  and exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'mentor'::public.app_role
  )
  or public.is_admin()
)
with check (
  mentor_id = (select auth.uid())
  and exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'mentor'::public.app_role
  )
  or public.is_admin()
);

drop policy if exists mentorship_session_requests_read on public.mentorship_session_requests;
create policy mentorship_session_requests_read
on public.mentorship_session_requests for select to authenticated
using (
  student_id = (select auth.uid())
  or mentor_id = (select auth.uid())
  or public.is_admin()
);

drop policy if exists mentorship_session_requests_student_insert on public.mentorship_session_requests;
create policy mentorship_session_requests_student_insert
on public.mentorship_session_requests for insert to authenticated
with check (
  student_id = (select auth.uid())
  and status = 'pending'
  and exists (
    select 1 from public.mentorship_enrollments e
    where e.id = enrollment_id
      and e.student_id = (select auth.uid())
      and e.mentor_id = mentorship_session_requests.mentor_id
      and e.status = 'active'
  )
);

drop policy if exists mentorship_session_requests_mentor_update on public.mentorship_session_requests;
create policy mentorship_session_requests_mentor_update
on public.mentorship_session_requests for update to authenticated
using (mentor_id = (select auth.uid()) or public.is_admin())
with check (mentor_id = (select auth.uid()) or public.is_admin());

grant select, insert, update, delete on
  public.mentorship_weekly_availability,
  public.mentorship_session_requests
to authenticated;

commit;
