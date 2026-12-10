-- AM Platform: initial identity, courses, enrollments and learning-content schema
-- Apply only to a new Supabase project after reviewing this migration.
begin;

create extension if not exists pgcrypto;

create type public.app_role as enum ('student', 'instructor', 'admin');
create type public.course_status as enum ('draft', 'published', 'archived');
create type public.enrollment_status as enum ('pending', 'active', 'suspended', 'completed', 'expired', 'cancelled');
create type public.publication_status as enum ('draft', 'published', 'archived');
create type public.lesson_kind as enum ('video', 'text', 'live', 'external');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  avatar_url text,
  role public.app_role not null default 'student',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.courses (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  slug text not null unique,
  description text,
  cover_path text,
  status public.course_status not null default 'draft',
  is_listed boolean not null default false,
  starts_at timestamptz,
  ends_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at is null or starts_at is null or ends_at > starts_at)
);

create table public.course_instructors (
  course_id uuid not null references public.courses(id) on delete cascade,
  instructor_id uuid not null references public.profiles(id) on delete cascade,
  assigned_by uuid references public.profiles(id) on delete set null,
  assigned_at timestamptz not null default now(),
  active boolean not null default true,
  primary key (course_id, instructor_id)
);

create table public.course_enrollments (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete restrict,
  student_id uuid not null references public.profiles(id) on delete restrict,
  status public.enrollment_status not null default 'active',
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  plan_id uuid,
  enrollment_source text not null default 'admin' check (enrollment_source in ('admin', 'migration', 'other')),
  admin_note text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at is null or ends_at > starts_at)
);

create unique index course_enrollments_one_active_per_student_course
  on public.course_enrollments(course_id, student_id)
  where status = 'active';

create index course_enrollments_student_idx on public.course_enrollments(student_id, status);
create index course_enrollments_course_idx on public.course_enrollments(course_id, status);

create table public.course_modules (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  title text not null,
  description text,
  sort_order integer not null default 0,
  status public.publication_status not null default 'draft',
  available_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index course_modules_course_order_idx on public.course_modules(course_id, sort_order);

create table public.course_lessons (
  id uuid primary key default gen_random_uuid(),
  module_id uuid not null references public.course_modules(id) on delete cascade,
  title text not null,
  description text,
  kind public.lesson_kind not null default 'video',
  content text,
  external_url text,
  duration_seconds integer check (duration_seconds is null or duration_seconds >= 0),
  sort_order integer not null default 0,
  status public.publication_status not null default 'draft',
  available_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index course_lessons_module_order_idx on public.course_lessons(module_id, sort_order);

create table public.course_materials (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  lesson_id uuid references public.course_lessons(id) on delete cascade,
  title text not null,
  description text,
  storage_path text,
  external_url text,
  mime_type text,
  file_size_bytes bigint check (file_size_bytes is null or file_size_bytes >= 0),
  status public.publication_status not null default 'draft',
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  check (storage_path is not null or external_url is not null)
);

create table public.live_classes (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  lesson_id uuid references public.course_lessons(id) on delete set null,
  title text not null,
  description text,
  meeting_url text not null,
  starts_at timestamptz not null,
  ends_at timestamptz,
  status public.publication_status not null default 'draft',
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  check (ends_at is null or ends_at > starts_at)
);

create table public.lesson_progress (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.course_lessons(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  completed_at timestamptz,
  last_position_seconds integer not null default 0 check (last_position_seconds >= 0),
  updated_at timestamptz not null default now(),
  unique (lesson_id, student_id)
);

create index lesson_progress_student_idx on public.lesson_progress(student_id);

-- Keep updated_at consistent.
create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_set_updated_at before update on public.profiles
for each row execute function public.set_updated_at();
create trigger courses_set_updated_at before update on public.courses
for each row execute function public.set_updated_at();
create trigger enrollments_set_updated_at before update on public.course_enrollments
for each row execute function public.set_updated_at();
create trigger modules_set_updated_at before update on public.course_modules
for each row execute function public.set_updated_at();
create trigger lessons_set_updated_at before update on public.course_lessons
for each row execute function public.set_updated_at();
create trigger progress_set_updated_at before update on public.lesson_progress
for each row execute function public.set_updated_at();

-- Public signup always creates a student profile; user metadata cannot set a role.
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, role)
  values (
    new.id,
    nullif(new.raw_user_meta_data ->> 'full_name', ''),
    'student'::public.app_role
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Authorization helpers. SECURITY DEFINER avoids recursive profile RLS checks.
create function public.current_app_role()
returns public.app_role
language sql
stable
security definer
set search_path = ''
as $$
  select p.role from public.profiles p where p.id = (select auth.uid());
$$;

create function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.current_app_role() = 'admin'::public.app_role, false);
$$;

create function public.is_active_course_instructor(target_course_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.course_instructors ci
    join public.profiles p on p.id = ci.instructor_id
    where ci.course_id = target_course_id
      and ci.instructor_id = (select auth.uid())
      and ci.active = true
      and p.role = 'instructor'::public.app_role
  );
$$;

create function public.has_active_enrollment(target_course_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.course_enrollments e
    where e.course_id = target_course_id
      and e.student_id = (select auth.uid())
      and e.status = 'active'::public.enrollment_status
      and e.starts_at <= now()
      and (e.ends_at is null or e.ends_at > now())
  );
$$;

-- Profiles: users can read their own profile and edit only safe fields.
alter table public.profiles enable row level security;
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (full_name, avatar_url) on public.profiles to authenticated;
create policy "profiles_select_self_or_admin"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()) or public.is_admin());
create policy "profiles_admin_select_all"
  on public.profiles for select to authenticated
  using (public.is_admin());
create policy "profiles_update_self_or_admin"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()) or public.is_admin())
  with check (id = (select auth.uid()) or public.is_admin());

-- Courses: published/listed courses form the public catalog; private course data is gated.
alter table public.courses enable row level security;
create policy "courses_read_catalog_or_authorized"
  on public.courses for select to anon, authenticated
  using (
    (status = 'published'::public.course_status and is_listed = true)
    or public.is_admin()
    or public.is_active_course_instructor(id)
    or public.has_active_enrollment(id)
  );
create policy "courses_admin_insert"
  on public.courses for insert to authenticated
  with check (public.is_admin());
create policy "courses_admin_update"
  on public.courses for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy "courses_admin_delete"
  on public.courses for delete to authenticated
  using (public.is_admin());

-- Only admins assign instructors; assignment requires an instructor profile.
alter table public.course_instructors enable row level security;
create policy "course_instructors_read_authorized"
  on public.course_instructors for select to authenticated
  using (
    public.is_admin()
    or instructor_id = (select auth.uid())
    or public.has_active_enrollment(course_id)
  );
create policy "course_instructors_admin_insert"
  on public.course_instructors for insert to authenticated
  with check (
    public.is_admin()
    and exists (
      select 1 from public.profiles p
      where p.id = instructor_id and p.role = 'instructor'::public.app_role
    )
  );
create policy "course_instructors_admin_update"
  on public.course_instructors for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy "course_instructors_admin_delete"
  on public.course_instructors for delete to authenticated
  using (public.is_admin());

-- Enrollment writes are admin-only. Students can inspect their own enrollment status.
alter table public.course_enrollments enable row level security;
create policy "enrollments_read_own_admin_or_course_instructor"
  on public.course_enrollments for select to authenticated
  using (
    student_id = (select auth.uid())
    or public.is_admin()
    or public.is_active_course_instructor(course_id)
  );
create policy "enrollments_admin_insert"
  on public.course_enrollments for insert to authenticated
  with check (
    public.is_admin()
    and exists (
      select 1 from public.profiles p
      where p.id = student_id and p.role = 'student'::public.app_role
    )
  );
create policy "enrollments_admin_update"
  on public.course_enrollments for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy "enrollments_admin_delete"
  on public.course_enrollments for delete to authenticated
  using (public.is_admin());

-- Shared authorization for modules/lessons/materials/live classes.
alter table public.course_modules enable row level security;
create policy "modules_read_course_members"
  on public.course_modules for select to authenticated
  using (
    public.is_admin()
    or public.is_active_course_instructor(course_id)
    or (
      public.has_active_enrollment(course_id)
      and status = 'published'::public.publication_status
      and (available_at is null or available_at <= now())
    )
  );
create policy "modules_instructors_insert"
  on public.course_modules for insert to authenticated
  with check (public.is_admin() or public.is_active_course_instructor(course_id));
create policy "modules_instructors_update"
  on public.course_modules for update to authenticated
  using (public.is_admin() or public.is_active_course_instructor(course_id))
  with check (public.is_admin() or public.is_active_course_instructor(course_id));
create policy "modules_admin_delete"
  on public.course_modules for delete to authenticated
  using (public.is_admin());

alter table public.course_lessons enable row level security;
create policy "lessons_read_course_members"
  on public.course_lessons for select to authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.course_modules m
      where m.id = module_id
        and (
          public.is_active_course_instructor(m.course_id)
          or (
            public.has_active_enrollment(m.course_id)
            and m.status = 'published'::public.publication_status
            and (m.available_at is null or m.available_at <= now())
            and status = 'published'::public.publication_status
            and (available_at is null or available_at <= now())
          )
        )
    )
  );
create policy "lessons_instructors_insert"
  on public.course_lessons for insert to authenticated
  with check (
    public.is_admin()
    or exists (
      select 1 from public.course_modules m
      where m.id = module_id and public.is_active_course_instructor(m.course_id)
    )
  );
create policy "lessons_instructors_update"
  on public.course_lessons for update to authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.course_modules m
      where m.id = module_id and public.is_active_course_instructor(m.course_id)
    )
  )
  with check (
    public.is_admin()
    or exists (
      select 1 from public.course_modules m
      where m.id = module_id and public.is_active_course_instructor(m.course_id)
    )
  );
create policy "lessons_admin_delete"
  on public.course_lessons for delete to authenticated
  using (public.is_admin());

alter table public.course_materials enable row level security;
create policy "materials_read_course_members"
  on public.course_materials for select to authenticated
  using (
    public.is_admin()
    or public.is_active_course_instructor(course_id)
    or (
      public.has_active_enrollment(course_id)
      and status = 'published'::public.publication_status
    )
  );
create policy "materials_instructors_insert"
  on public.course_materials for insert to authenticated
  with check (public.is_admin() or public.is_active_course_instructor(course_id));
create policy "materials_instructors_update"
  on public.course_materials for update to authenticated
  using (public.is_admin() or public.is_active_course_instructor(course_id))
  with check (public.is_admin() or public.is_active_course_instructor(course_id));
create policy "materials_admin_delete"
  on public.course_materials for delete to authenticated
  using (public.is_admin());

alter table public.live_classes enable row level security;
create policy "live_classes_read_course_members"
  on public.live_classes for select to authenticated
  using (
    public.is_admin()
    or public.is_active_course_instructor(course_id)
    or (
      public.has_active_enrollment(course_id)
      and status = 'published'::public.publication_status
      and starts_at > now() - interval '1 day'
    )
  );
create policy "live_classes_instructors_insert"
  on public.live_classes for insert to authenticated
  with check (public.is_admin() or public.is_active_course_instructor(course_id));
create policy "live_classes_instructors_update"
  on public.live_classes for update to authenticated
  using (public.is_admin() or public.is_active_course_instructor(course_id))
  with check (public.is_admin() or public.is_active_course_instructor(course_id));
create policy "live_classes_admin_delete"
  on public.live_classes for delete to authenticated
  using (public.is_admin());

-- Students manage only their own progress, and only inside an active enrollment.
alter table public.lesson_progress enable row level security;
create policy "progress_read_own_or_admin_or_instructor"
  on public.lesson_progress for select to authenticated
  using (
    student_id = (select auth.uid())
    or public.is_admin()
    or exists (
      select 1 from public.course_lessons l
      join public.course_modules m on m.id = l.module_id
      where l.id = lesson_id and public.is_active_course_instructor(m.course_id)
    )
  );
create policy "progress_insert_own_active_enrollment"
  on public.lesson_progress for insert to authenticated
  with check (
    student_id = (select auth.uid())
    and exists (
      select 1 from public.course_lessons l
      join public.course_modules m on m.id = l.module_id
      where l.id = lesson_id and public.has_active_enrollment(m.course_id)
    )
  );
create policy "progress_update_own_active_enrollment"
  on public.lesson_progress for update to authenticated
  using (student_id = (select auth.uid()))
  with check (
    student_id = (select auth.uid())
    and exists (
      select 1 from public.course_lessons l
      join public.course_modules m on m.id = l.module_id
      where l.id = lesson_id and public.has_active_enrollment(m.course_id)
    )
  );

-- Do not expose internal authorization helpers as public RPC endpoints.
revoke all on function public.current_app_role() from public, anon;
revoke all on function public.is_admin() from public, anon;
revoke all on function public.is_active_course_instructor(uuid) from public, anon;
revoke all on function public.has_active_enrollment(uuid) from public, anon;
grant execute on function public.current_app_role() to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_active_course_instructor(uuid) to authenticated;
grant execute on function public.has_active_enrollment(uuid) to authenticated;

commit;
