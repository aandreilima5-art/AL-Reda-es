-- Estrutura inicial das aulas particulares: catálogo controlado e vínculo explícito entre professores e disciplinas.
begin;

create table if not exists public.private_lesson_subjects (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  is_active boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists private_lesson_subjects_name_unique
  on public.private_lesson_subjects (lower(name));

create table if not exists public.private_lesson_teacher_subjects (
  teacher_id uuid not null references public.private_teacher_profiles(profile_id) on delete cascade,
  subject_id uuid not null references public.private_lesson_subjects(id) on delete cascade,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (teacher_id, subject_id)
);

create table if not exists public.private_lesson_requests (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete restrict,
  teacher_id uuid not null references public.private_teacher_profiles(profile_id) on delete restrict,
  subject_id uuid not null references public.private_lesson_subjects(id) on delete restrict,
  student_message text,
  status text not null default 'pending'
    check (status in ('pending','accepted','declined','cancelled','scheduled','completed')),
  teacher_message text,
  requested_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.private_lesson_subjects enable row level security;
alter table public.private_lesson_teacher_subjects enable row level security;
alter table public.private_lesson_requests enable row level security;

drop policy if exists "Admins manage private lesson subjects" on public.private_lesson_subjects;
create policy "Admins manage private lesson subjects" on public.private_lesson_subjects
for all to authenticated
using (exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'::public.app_role))
with check (exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'::public.app_role));

drop policy if exists "Authenticated users read active private lesson subjects" on public.private_lesson_subjects;
create policy "Authenticated users read active private lesson subjects" on public.private_lesson_subjects
for select to authenticated using (is_active=true);

drop policy if exists "Admins manage teacher subject links" on public.private_lesson_teacher_subjects;
create policy "Admins manage teacher subject links" on public.private_lesson_teacher_subjects
for all to authenticated
using (exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'::public.app_role))
with check (exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'::public.app_role));

drop policy if exists "Teachers read own subject links" on public.private_lesson_teacher_subjects;
create policy "Teachers read own subject links" on public.private_lesson_teacher_subjects
for select to authenticated using (teacher_id=auth.uid());

drop policy if exists "Students create own private lesson requests" on public.private_lesson_requests;
create policy "Students create own private lesson requests" on public.private_lesson_requests
for insert to authenticated
with check (
  student_id=auth.uid()
  and exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='student'::public.app_role)
  and exists(select 1 from public.private_teacher_profiles t where t.profile_id=teacher_id and t.is_enabled=true)
  and exists(select 1 from public.private_lesson_subjects s where s.id=subject_id and s.is_active=true)
  and exists(select 1 from public.private_lesson_teacher_subjects ts where ts.teacher_id=teacher_id and ts.subject_id=subject_id and ts.is_active=true)
);

drop policy if exists "Students and assigned teachers read private lesson requests" on public.private_lesson_requests;
create policy "Students and assigned teachers read private lesson requests" on public.private_lesson_requests
for select to authenticated
using (student_id=auth.uid() or teacher_id=auth.uid() or exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'::public.app_role));

drop policy if exists "Assigned teachers update private lesson requests" on public.private_lesson_requests;
create policy "Assigned teachers update private lesson requests" on public.private_lesson_requests
for update to authenticated
using (teacher_id=auth.uid())
with check (teacher_id=auth.uid());

grant select on public.private_lesson_subjects to authenticated;
grant select on public.private_lesson_teacher_subjects to authenticated;
grant select,insert,update on public.private_lesson_requests to authenticated;
grant all on public.private_lesson_subjects, public.private_lesson_teacher_subjects to authenticated;

commit;
