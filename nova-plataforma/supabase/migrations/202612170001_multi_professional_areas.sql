-- Independent professional-area access: a single account may have multiple professional areas.
begin;

create table if not exists public.private_teacher_profiles (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  is_enabled boolean not null default false,
  bio text,
  specialties text[] not null default '{}',
  modalities text[] not null default array['online']::text[],
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  enabled_at timestamptz
);

alter table public.private_teacher_profiles enable row level security;

drop policy if exists "Admins manage private teacher profiles" on public.private_teacher_profiles;
create policy "Admins manage private teacher profiles"
on public.private_teacher_profiles
for all
to authenticated
using (exists (
  select 1 from public.profiles p
  where p.id = auth.uid() and p.role = 'admin'::public.app_role
))
with check (exists (
  select 1 from public.profiles p
  where p.id = auth.uid() and p.role = 'admin'::public.app_role
));

drop policy if exists "Teachers read own professional profile" on public.private_teacher_profiles;
create policy "Teachers read own professional profile"
on public.private_teacher_profiles
for select
to authenticated
using (profile_id = auth.uid());

create or replace function public.set_private_teacher_access(
  target_profile_id uuid,
  enabled boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin'::public.app_role
  ) then
    raise exception 'Apenas administradores podem gerenciar o acesso de professores.';
  end if;

  if enabled then
    insert into public.private_teacher_profiles(profile_id,is_enabled,enabled_at)
    values(target_profile_id,true,now())
    on conflict(profile_id) do update
      set is_enabled=true, enabled_at=now(), updated_at=now();
  else
    update public.private_teacher_profiles
    set is_enabled=false, updated_at=now()
    where profile_id=target_profile_id;
  end if;
end;
$$;

revoke all on function public.set_private_teacher_access(uuid,boolean) from public, anon;
grant execute on function public.set_private_teacher_access(uuid,boolean) to authenticated;

commit;
