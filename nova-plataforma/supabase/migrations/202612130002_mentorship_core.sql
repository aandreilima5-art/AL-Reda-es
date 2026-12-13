-- Estrutura inicial da Mentoria individual da Redações S.A.
create table if not exists public.mentorship_plans (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 2 and 120),
  description text,
  duration_days integer not null default 30 check (duration_days between 1 and 730),
  price_cents integer not null default 0 check (price_cents >= 0),
  active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.mentorship_enrollments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete restrict,
  mentor_id uuid references public.profiles(id) on delete set null,
  plan_id uuid references public.mentorship_plans(id) on delete set null,
  status text not null default 'pending' check (status in ('pending','active','paused','completed','cancelled')),
  starts_at timestamptz,
  ends_at timestamptz,
  admin_notes text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at is null or starts_at is null or ends_at > starts_at)
);
create index if not exists mentorship_enrollments_student_idx on public.mentorship_enrollments(student_id,status);
create index if not exists mentorship_enrollments_mentor_idx on public.mentorship_enrollments(mentor_id,status);

create table if not exists public.mentorship_study_plans (
  id uuid primary key default gen_random_uuid(),
  enrollment_id uuid not null unique references public.mentorship_enrollments(id) on delete cascade,
  title text not null default 'Meu plano de estudos',
  objective text,
  content text not null default '',
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.mentorship_goals (
  id uuid primary key default gen_random_uuid(),
  enrollment_id uuid not null references public.mentorship_enrollments(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 180),
  description text,
  due_date date,
  status text not null default 'pending' check (status in ('pending','in_progress','completed')),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists mentorship_goals_enrollment_idx on public.mentorship_goals(enrollment_id,due_date);

create table if not exists public.mentorship_sessions (
  id uuid primary key default gen_random_uuid(),
  enrollment_id uuid not null references public.mentorship_enrollments(id) on delete cascade,
  scheduled_at timestamptz not null,
  duration_minutes integer not null default 60 check (duration_minutes between 15 and 240),
  meeting_url text,
  notes text,
  status text not null default 'scheduled' check (status in ('scheduled','completed','cancelled')),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists mentorship_sessions_enrollment_idx on public.mentorship_sessions(enrollment_id,scheduled_at);

alter table public.mentorship_plans enable row level security;
alter table public.mentorship_enrollments enable row level security;
alter table public.mentorship_study_plans enable row level security;
alter table public.mentorship_goals enable row level security;
alter table public.mentorship_sessions enable row level security;

drop policy if exists "Admins manage mentorship plans" on public.mentorship_plans;
create policy "Admins manage mentorship plans" on public.mentorship_plans for all to authenticated
using (exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'))
with check (exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'));
drop policy if exists "Authenticated read active mentorship plans" on public.mentorship_plans;
create policy "Authenticated read active mentorship plans" on public.mentorship_plans for select to authenticated using (active=true);

drop policy if exists "Admins manage mentorship enrollments" on public.mentorship_enrollments;
create policy "Admins manage mentorship enrollments" on public.mentorship_enrollments for all to authenticated
using (exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'))
with check (exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'));
drop policy if exists "Students read own mentorship enrollments" on public.mentorship_enrollments;
create policy "Students read own mentorship enrollments" on public.mentorship_enrollments for select to authenticated using (student_id=auth.uid());
drop policy if exists "Mentors read assigned mentorship enrollments" on public.mentorship_enrollments;
create policy "Mentors read assigned mentorship enrollments" on public.mentorship_enrollments for select to authenticated using (mentor_id=auth.uid());

drop policy if exists "Mentorship participants read study plans" on public.mentorship_study_plans;
create policy "Mentorship participants read study plans" on public.mentorship_study_plans for select to authenticated
using (exists(select 1 from public.mentorship_enrollments e where e.id=enrollment_id and (e.student_id=auth.uid() or e.mentor_id=auth.uid() or exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'))));
drop policy if exists "Mentors and admins manage study plans" on public.mentorship_study_plans;
create policy "Mentors and admins manage study plans" on public.mentorship_study_plans for all to authenticated
using (exists(select 1 from public.mentorship_enrollments e where e.id=enrollment_id and (e.mentor_id=auth.uid() or exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'))))
with check (exists(select 1 from public.mentorship_enrollments e where e.id=enrollment_id and (e.mentor_id=auth.uid() or exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'))));

drop policy if exists "Mentorship participants read goals" on public.mentorship_goals;
create policy "Mentorship participants read goals" on public.mentorship_goals for select to authenticated
using (exists(select 1 from public.mentorship_enrollments e where e.id=enrollment_id and (e.student_id=auth.uid() or e.mentor_id=auth.uid() or exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'))));
drop policy if exists "Mentors and admins manage goals" on public.mentorship_goals;
create policy "Mentors and admins manage goals" on public.mentorship_goals for all to authenticated
using (exists(select 1 from public.mentorship_enrollments e where e.id=enrollment_id and (e.mentor_id=auth.uid() or exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'))))
with check (exists(select 1 from public.mentorship_enrollments e where e.id=enrollment_id and (e.mentor_id=auth.uid() or exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'))));

drop policy if exists "Mentorship participants read sessions" on public.mentorship_sessions;
create policy "Mentorship participants read sessions" on public.mentorship_sessions for select to authenticated
using (exists(select 1 from public.mentorship_enrollments e where e.id=enrollment_id and (e.student_id=auth.uid() or e.mentor_id=auth.uid() or exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'))));
drop policy if exists "Mentors and admins manage sessions" on public.mentorship_sessions;
create policy "Mentors and admins manage sessions" on public.mentorship_sessions for all to authenticated
using (exists(select 1 from public.mentorship_enrollments e where e.id=enrollment_id and (e.mentor_id=auth.uid() or exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'))))
with check (exists(select 1 from public.mentorship_enrollments e where e.id=enrollment_id and (e.mentor_id=auth.uid() or exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'))));

grant select,insert,update,delete on public.mentorship_plans, public.mentorship_enrollments,
 public.mentorship_study_plans, public.mentorship_goals, public.mentorship_sessions to authenticated;
