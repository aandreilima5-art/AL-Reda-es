-- Permite que um administrador promova outra conta sem expor
-- permissões de atualização da coluna role aos clientes comuns.
create or replace function public.promote_profile_to_admin(target_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  actor_role public.app_role;
  affected_rows integer;
begin
  if auth.uid() is null then
    raise exception 'not_admin';
  end if;

  select role into actor_role
  from public.profiles
  where id = auth.uid();

  if actor_role is distinct from 'admin'::public.app_role then
    raise exception 'not_admin';
  end if;

  if target_user_id is null then
    raise exception 'profile_not_found';
  end if;

  update public.profiles
  set role = 'admin'::public.app_role
  where id = target_user_id
    and role <> 'admin'::public.app_role;

  get diagnostics affected_rows = row_count;

  if affected_rows = 0 then
    if exists (select 1 from public.profiles where id = target_user_id and role = 'admin'::public.app_role) then
      raise exception 'already_admin';
    end if;
    raise exception 'profile_not_found';
  end if;

  return true;
end;
$$;

revoke all on function public.promote_profile_to_admin(uuid) from public, anon;
grant execute on function public.promote_profile_to_admin(uuid) to authenticated;
