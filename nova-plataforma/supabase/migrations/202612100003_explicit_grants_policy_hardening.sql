-- AM Platform: explicit API grants and policy hardening
-- Apply after 202612100001_initial_schema.sql and 202612100002_anon_catalog_policy_helpers.sql.
begin;

-- Schema usage is required in addition to table privileges.
grant usage on schema public to anon, authenticated;

-- Anonymous visitors may read only the public course catalog.
grant select on public.courses to anon;

-- Authenticated users receive table privileges; RLS remains the authorization
-- boundary for rows and operations. Profiles are handled separately so users
-- cannot update their role or other protected columns.
grant select on public.profiles to authenticated;
grant update (full_name, avatar_url) on public.profiles to authenticated;

grant select, insert, update, delete on
  public.courses,
  public.course_instructors,
  public.course_enrollments,
  public.course_modules,
  public.course_lessons,
  public.course_materials,
  public.live_classes,
  public.lesson_progress
to authenticated;

-- Remove a redundant profile SELECT policy; the remaining policy already
-- grants admins access to all profiles and users access to their own.
drop policy if exists "profiles_admin_select_all" on public.profiles;

-- Prevent an admin update from assigning a non-instructor profile to a course.
drop policy if exists "course_instructors_admin_update" on public.course_instructors;
create policy "course_instructors_admin_update"
  on public.course_instructors for update to authenticated
  using (public.is_admin())
  with check (
    public.is_admin()
    and exists (
      select 1 from public.profiles p
      where p.id = instructor_id
        and p.role = 'instructor'::public.app_role
    )
  );

-- Keep enrollment updates consistent with the student-only enrollment model.
drop policy if exists "enrollments_admin_update" on public.course_enrollments;
create policy "enrollments_admin_update"
  on public.course_enrollments for update to authenticated
  using (public.is_admin())
  with check (
    public.is_admin()
    and exists (
      select 1 from public.profiles p
      where p.id = student_id
        and p.role = 'student'::public.app_role
    )
  );

commit;
