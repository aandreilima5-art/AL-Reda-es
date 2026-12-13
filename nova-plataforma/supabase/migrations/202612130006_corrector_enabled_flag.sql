-- Separa habilitação da função de corretor da disponibilidade pública para receber novas redações.
alter table public.corrector_profiles
  add column if not exists is_enabled boolean not null default true;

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
    join public.profiles p on p.id = cp.profile_id
    where cp.profile_id = target_user_id
      and cp.is_enabled = true
      and p.role in ('corrector'::public.app_role, 'mentor'::public.app_role)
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
    join public.profiles p on p.id = cp.profile_id
    where cp.profile_id = target_user_id
      and cp.is_enabled = true
      and cp.is_available = true
      and p.role in ('corrector'::public.app_role, 'mentor'::public.app_role)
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
declare current_role public.app_role;
begin
  if not public.is_admin() then
    raise exception 'Apenas administradores podem habilitar corretores.';
  end if;

  select role into current_role
  from public.profiles
  where id = target_user_id
  for update;

  if not found then raise exception 'Perfil não encontrado.'; end if;

  if should_enable then
    if current_role not in (
      'student'::public.app_role,
      'corrector'::public.app_role,
      'mentor'::public.app_role
    ) then
      raise exception 'Somente alunos ou mentores podem atuar como corretores.';
    end if;
    if current_role = 'student'::public.app_role then
      update public.profiles set role = 'corrector'::public.app_role where id = target_user_id;
    end if;
    insert into public.corrector_profiles(profile_id,is_available,is_enabled)
    values(target_user_id,true,true)
    on conflict(profile_id) do update set is_enabled=true,is_available=true;
  else
    update public.corrector_profiles
    set is_enabled=false,is_available=false
    where profile_id=target_user_id;
    if current_role = 'corrector'::public.app_role then
      update public.profiles set role='student'::public.app_role where id=target_user_id;
    end if;
  end if;
end;
$$;

revoke all on function public.is_corrector_account(uuid) from public, anon;
revoke all on function public.is_public_corrector(uuid) from public, anon;
revoke all on function public.admin_set_corrector_access(uuid,boolean) from public, anon;
grant execute on function public.is_corrector_account(uuid) to authenticated;
grant execute on function public.is_public_corrector(uuid) to authenticated;
grant execute on function public.admin_set_corrector_access(uuid,boolean) to authenticated;
