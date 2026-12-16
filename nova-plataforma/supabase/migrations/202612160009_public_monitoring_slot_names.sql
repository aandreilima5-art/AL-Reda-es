-- Return only public monitoria slot details and the assigned monitor's display name.
-- SECURITY DEFINER bypasses profile/slot RLS while exposing no private profile fields.
begin;

create or replace function public.list_student_monitoring_slots()
returns table (
  id uuid,
  starts_at timestamptz,
  ends_at timestamptz,
  status text,
  booked_by uuid,
  corrector_name text
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    s.id,
    s.starts_at,
    s.ends_at,
    s.status::text,
    s.booked_by,
    coalesce(nullif(trim(p.full_name), ''), 'Monitor sem nome cadastrado') as corrector_name
  from public.monitoring_availability_slots s
  join public.profiles p on p.id = s.created_by
  where auth.uid() is not null
    and s.starts_at >= now()
    and (s.status = 'available' or s.booked_by = auth.uid())
  order by s.starts_at;
$$;

revoke all on function public.list_student_monitoring_slots() from public, anon;
grant execute on function public.list_student_monitoring_slots() to authenticated;

commit;
