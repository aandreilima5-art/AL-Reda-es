begin;

-- Indexes for the actual filters in frequently visited pages.
-- No permission changes, no user data changes.
create index if not exists profiles_role_recent_idx on public.profiles(role,created_at desc,id);
create index if not exists profiles_role_name_idx on public.profiles(role,full_name,id);
create index if not exists student_general_questions_status_student_idx on public.student_general_questions(student_id,status);
create index if not exists mentorship_goals_pending_due_idx on public.mentorship_goals(due_date) where status in ('pending','in_progress');
create index if not exists monitoring_slots_booked_student_start_idx on public.monitoring_availability_slots(booked_by,starts_at) where status in ('booked','cancelled');
create index if not exists essay_corrections_completed_essay_idx on public.essay_corrections(essay_id,completed_at desc) where status='completed';

-- Count only the visible page, at the database, without returning individual essays.
-- The caller must be an administrator and existing RLS stays in force.
create or replace function public.admin_student_essay_counts(target_students uuid[])
returns table(student_id uuid,essay_count bigint)
language sql stable security invoker set search_path='' as $$
  select e.student_id,count(*) from public.essays e
  where auth.uid() is not null
    and exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin')
    and cardinality(target_students) between 1 and 100
    and e.student_id=any(target_students)
  group by e.student_id;
$$;
revoke all on function public.admin_student_essay_counts(uuid[]) from public,anon,authenticated;
grant execute on function public.admin_student_essay_counts(uuid[]) to authenticated;
commit;
