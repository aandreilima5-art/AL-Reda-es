-- Public directory for active essay correctors. Exposes only fields needed by students.
begin;

create or replace function public.list_public_essay_correctors()
returns table (
  profile_id uuid,
  full_name text,
  bio text,
  specialties text[]
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    cp.profile_id,
    coalesce(nullif(trim(p.full_name), ''), 'Nome não cadastrado') as full_name,
    cp.bio,
    coalesce(
      array_agg(distinct cs.name) filter (where cs.name is not null),
      '{}'::text[]
    ) as specialties
  from public.corrector_profiles cp
  join public.profiles p on p.id = cp.profile_id
  left join public.corrector_specialty_links csl on csl.corrector_id = cp.profile_id
  left join public.corrector_specialties cs on cs.id = csl.specialty_id and cs.active = true
  where cp.is_enabled = true
    and cp.is_available = true
    and p.role in ('corrector'::public.app_role, 'mentor'::public.app_role)
  group by cp.profile_id, p.full_name, cp.bio
  order by coalesce(nullif(trim(p.full_name), ''), 'Nome não cadastrado');
$$;

revoke all on function public.list_public_essay_correctors() from public, anon;
grant execute on function public.list_public_essay_correctors() to authenticated;

commit;
