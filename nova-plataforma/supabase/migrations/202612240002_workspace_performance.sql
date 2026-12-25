begin;

-- Only the authenticated account's navigation context. SECURITY INVOKER
-- preserves every existing RLS policy; there is no target-user parameter.
create or replace function public.get_my_workspace_context()
returns jsonb language sql stable security invoker set search_path='' as $$
  select jsonb_build_object(
    'name',p.full_name,
    'hasProfile',p.id is not null,
    'role',coalesce(p.role::text,'student'),
    'corrector',coalesce(cp.is_enabled,false),
    'correctorAvailable',coalesce(cp.is_available,false),
    'monitor',exists(select 1 from public.accompaniment_monitor_profiles x where x.profile_id=u.id and x.is_enabled),
    'interactive',exists(select 1 from public.interactive_monitor_profiles x where x.profile_id=u.id and x.is_enabled),
    'instructor',exists(select 1 from public.course_instructors x where x.instructor_id=u.id and x.active),
    'teacher',exists(select 1 from public.private_teacher_profiles x where x.profile_id=u.id and x.is_enabled),
    'mentor',exists(select 1 from public.mentor_profiles x where x.profile_id=u.id and x.is_enabled),
    'mentorship',exists(select 1 from public.mentorship_enrollments x where x.student_id=u.id)
      or coalesce((select sum(x.amount_delta) from public.mentorship_credit_transactions x where x.student_id=u.id),0)>0,
    'support',exists(select 1 from public.support_agent_departments x where x.profile_id=u.id),
    'unread',(select count(*) from public.user_notifications x where x.user_id=u.id and x.in_app_visible and x.read_at is null)
  )
  from (select auth.uid() as id) u
  left join public.profiles p on p.id=u.id
  left join public.corrector_profiles cp on cp.profile_id=u.id
  where u.id is not null;
$$;
revoke all on function public.get_my_workspace_context() from public,anon,authenticated;
grant execute on function public.get_my_workspace_context() to authenticated;

-- Frequently used queue and notification predicates. No row changes.
create index if not exists essays_shared_queue_pending_idx
  on public.essays(submitted_at,id) where status='submitted';
create index if not exists essay_assignments_active_corrector_time_idx
  on public.essay_assignments(corrector_id,assigned_at) where status='active';
create index if not exists user_notifications_visible_unread_idx
  on public.user_notifications(user_id) where in_app_visible and read_at is null;
create index if not exists essay_cancellation_requests_decider_idx
  on public.essay_cancellation_requests(decided_by,requested_at desc);
create index if not exists essay_cancellation_requests_requester_idx
  on public.essay_cancellation_requests(requested_by,requested_at desc);
-- Dashboard loads need not regenerate the shared 14-week schedule on
-- every request. The actual monitoring workspace and schedule edits retain
-- their original immediate synchronization. No private rows are cached.
create table if not exists public.dashboard_monitor_sync_state (
  singleton boolean primary key default true check(singleton),
  synced_at timestamptz not null default '-infinity'
);
alter table public.dashboard_monitor_sync_state enable row level security;
revoke all on public.dashboard_monitor_sync_state from public,anon,authenticated;
insert into public.dashboard_monitor_sync_state(singleton) values(true) on conflict do nothing;
create or replace function public.sync_dashboard_monitoring_if_due()
returns void language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null then raise exception 'Acesso restrito.'; end if;
  if exists(select 1 from public.dashboard_monitor_sync_state where singleton and synced_at>now()-interval '1 minute') then return; end if;
  -- Other users can read the existing calendar while a sync is in progress.
  if not pg_catalog.pg_try_advisory_xact_lock(72604021) then return; end if;
  if exists(select 1 from public.dashboard_monitor_sync_state where singleton and synced_at>now()-interval '1 minute') then return; end if;
  perform public.sync_interactive_monitoring_weekly_sessions();
  update public.dashboard_monitor_sync_state set synced_at=now() where singleton;
end $$;
revoke all on function public.sync_dashboard_monitoring_if_due() from public,anon,authenticated;
grant execute on function public.sync_dashboard_monitoring_if_due() to authenticated;
commit;
