-- Allow anonymous catalog queries to evaluate the course visibility policy.
-- These helpers disclose only boolean authorization results and return false
-- for anonymous users where a signed-in identity is required.
grant execute on function public.is_admin() to anon;
grant execute on function public.is_active_course_instructor(uuid) to anon;
grant execute on function public.has_active_enrollment(uuid) to anon;
