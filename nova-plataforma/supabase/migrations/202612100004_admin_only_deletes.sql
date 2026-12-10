-- Enforce administrator-only deletion across course administration and content.
-- Instructors may create, edit and publish content in assigned courses, but cannot delete it.
begin;

drop policy if exists "courses_admin_delete" on public.courses;
create policy "courses_admin_delete"
  on public.courses for delete to authenticated
  using (public.is_admin());

drop policy if exists "course_instructors_admin_delete" on public.course_instructors;
create policy "course_instructors_admin_delete"
  on public.course_instructors for delete to authenticated
  using (public.is_admin());

drop policy if exists "enrollments_admin_delete" on public.course_enrollments;
create policy "enrollments_admin_delete"
  on public.course_enrollments for delete to authenticated
  using (public.is_admin());

drop policy if exists "modules_admin_delete" on public.course_modules;
create policy "modules_admin_delete"
  on public.course_modules for delete to authenticated
  using (public.is_admin());

drop policy if exists "lessons_admin_delete" on public.course_lessons;
create policy "lessons_admin_delete"
  on public.course_lessons for delete to authenticated
  using (public.is_admin());

drop policy if exists "materials_admin_delete" on public.course_materials;
create policy "materials_admin_delete"
  on public.course_materials for delete to authenticated
  using (public.is_admin());

drop policy if exists "live_classes_admin_delete" on public.live_classes;
create policy "live_classes_admin_delete"
  on public.live_classes for delete to authenticated
  using (public.is_admin());

commit;
