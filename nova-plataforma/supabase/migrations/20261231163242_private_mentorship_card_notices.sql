-- Administrative notices are separate from the student-readable enrollment row.
create table public.mentorship_card_notices (
 enrollment_id uuid primary key references public.mentorship_enrollments(id) on delete cascade,
 notice text not null check(char_length(notice) between 1 and 500),
 updated_by uuid not null references public.profiles(id),
 updated_at timestamptz not null default now()
);
alter table public.mentorship_card_notices enable row level security;
revoke all on public.mentorship_card_notices from public,anon,authenticated;
grant select,insert,update,delete on public.mentorship_card_notices to authenticated;
create policy mentorship_card_notices_admin on public.mentorship_card_notices for all to authenticated using(public.is_admin()) with check(public.is_admin() and (select auth.uid())=updated_by);
create or replace function agenda_private.mentor_card_alerts()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a uuid:=auth.uid(); result jsonb;
begin
 if a is null or not (public.is_admin() or exists(select 1 from public.mentorship_enrollments where mentor_id=a)) then return '[]'::jsonb;end if;
 select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) into result from (
 select e.id enrollment_id,
 (select count(*) from public.mentorship_goals g where g.enrollment_id=e.id and g.status<>'completed' and g.due_date<(now() at time zone 'America/Recife')::date) overdue,
 (select count(*) from public.mentorship_performance_alerts v where v.enrollment_id=e.id and v.source_type='simulado' and v.created_at>now()-interval '30 days') simulado_drop,
 (select count(*) from public.mentorship_performance_alerts v where v.enrollment_id=e.id and v.source_type='essay' and v.created_at>now()-interval '30 days') essay_drop,
 (select count(*) from public.mentorship_missed_commitments c where c.enrollment_id=e.id and c.due_day>=(now() at time zone 'America/Recife')::date-7) missed,
 greatest(0,((now() at time zone 'America/Recife')::date-(coalesce((select max(submitted_at) from public.essays s where s.student_id=e.student_id and s.status not in ('draft','cancelled')),e.created_at) at time zone 'America/Recife')::date)) essay_days,
 (select count(*) from public.qb_attempts q where q.user_id=e.student_id and q.created_at>=now()-interval '7 days') questions,
 (select n.notice from public.mentorship_card_notices n where n.enrollment_id=e.id) as admin_notes
 from public.mentorship_enrollments e where e.status='active' and (e.mentor_id=a or public.is_admin())
 ) x;
 return result;
end $$;
