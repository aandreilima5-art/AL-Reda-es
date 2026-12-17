-- Let students mark only their own active mentorship goals as completed or pending.
drop policy if exists "Students update own mentorship goal completion" on public.mentorship_goals;
create policy "Students update own mentorship goal completion"
on public.mentorship_goals
for update
to authenticated
using (
  exists (
    select 1 from public.mentorship_enrollments e
    where e.id = mentorship_goals.enrollment_id
      and e.student_id = auth.uid()
      and e.status = 'active'
  )
)
with check (
  exists (
    select 1 from public.mentorship_enrollments e
    where e.id = mentorship_goals.enrollment_id
      and e.student_id = auth.uid()
      and e.status = 'active'
  )
);

-- Restrict student-facing updates to the status field; mentors/admins retain their existing policies.
grant update (status, updated_at) on public.mentorship_goals to authenticated;
