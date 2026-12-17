-- Acesso de mentor independente do papel principal da conta.
begin;

create table if not exists public.mentor_profiles (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  is_enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  enabled_at timestamptz
);

alter table public.mentor_profiles enable row level security;

drop policy if exists "Admins manage mentor profiles" on public.mentor_profiles;
create policy "Admins manage mentor profiles"
on public.mentor_profiles
for all
to authenticated
using (public.is_admin())
with check (public.is_admin());

drop policy if exists "Mentors read own professional profile" on public.mentor_profiles;
create policy "Mentors read own professional profile"
on public.mentor_profiles
for select
to authenticated
using (profile_id = auth.uid());

create or replace function public.set_mentor_access(
  target_profile_id uuid,
  enabled boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Apenas administradores podem gerenciar o acesso de mentores.';
  end if;

  if not exists (
    select 1 from public.profiles p
    where p.id = target_profile_id
      and p.role <> 'admin'::public.app_role
  ) then
    raise exception 'Conta não encontrada ou não elegível.';
  end if;

  if enabled then
    insert into public.mentor_profiles(profile_id,is_enabled,enabled_at)
    values(target_profile_id,true,now())
    on conflict(profile_id) do update
      set is_enabled=true, enabled_at=now(), updated_at=now();
  else
    update public.mentor_profiles
    set is_enabled=false, updated_at=now()
    where profile_id=target_profile_id;
  end if;
end;
$$;

revoke all on function public.set_mentor_access(uuid,boolean) from public, anon;
grant execute on function public.set_mentor_access(uuid,boolean) to authenticated;

commit;
