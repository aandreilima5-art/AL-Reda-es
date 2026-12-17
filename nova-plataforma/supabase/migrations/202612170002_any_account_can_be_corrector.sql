-- Permite habilitar como corretor qualquer conta não administrativa.
-- A função profissional é independente do papel-base e não altera outras permissões.
begin;

create or replace function public.is_corrector_account(target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.corrector_profiles cp
    where cp.profile_id = target_user_id
      and cp.is_enabled = true
  );
$$;

create or replace function public.is_public_corrector(target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.corrector_profiles cp
    where cp.profile_id = target_user_id
      and cp.is_enabled = true
      and cp.is_available = true
  );
$$;

create or replace function public.admin_set_corrector_access(
  target_user_id uuid,
  should_enable boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Apenas administradores podem habilitar corretores.';
  end if;

  if not exists (
    select 1 from public.profiles p
    where p.id = target_user_id
      and p.role <> 'admin'::public.app_role
  ) then
    raise exception 'Conta não encontrada ou não elegível.';
  end if;

  if should_enable then
    insert into public.corrector_profiles(profile_id, is_available, is_enabled)
    values (target_user_id, true, true)
    on conflict (profile_id) do update
      set is_enabled = true, is_available = true;
  else
    update public.corrector_profiles
    set is_enabled = false, is_available = false
    where profile_id = target_user_id;
  end if;
end;
$$;

revoke all on function public.is_corrector_account(uuid) from public, anon;
revoke all on function public.is_public_corrector(uuid) from public, anon;
revoke all on function public.admin_set_corrector_access(uuid, boolean) from public, anon;
grant execute on function public.is_corrector_account(uuid) to authenticated;
grant execute on function public.is_public_corrector(uuid) to authenticated;
grant execute on function public.admin_set_corrector_access(uuid, boolean) to authenticated;

commit;
