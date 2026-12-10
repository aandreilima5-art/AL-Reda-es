-- Admin-only instructor account promotion and course assignment support.
begin;

create or replace function public.admin_set_instructor_role(
  target_user_id uuid,
  should_be_instructor boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_role public.app_role;
begin
  if not public.is_admin() then
    raise exception 'Apenas administradores podem alterar o perfil de instrutores.';
  end if;

  select p.role into current_role
  from public.profiles p
  where p.id = target_user_id
  for update;

  if not found then
    raise exception 'Perfil não encontrado.';
  end if;

  if should_be_instructor then
    if current_role <> 'student'::public.app_role
       and current_role <> 'instructor'::public.app_role then
      raise exception 'Somente contas de aluno podem ser promovidas a instrutor.';
    end if;
    update public.profiles set role = 'instructor'::public.app_role where id = target_user_id;
  else
    if current_role <> 'instructor'::public.app_role then
      raise exception 'A conta selecionada não é de instrutor.';
    end if;
    update public.profiles set role = 'student'::public.app_role where id = target_user_id;
    update public.course_instructors set active = false where instructor_id = target_user_id;
  end if;
end;
$$;

revoke all on function public.admin_set_instructor_role(uuid, boolean) from public, anon;
grant execute on function public.admin_set_instructor_role(uuid, boolean) to authenticated;

commit;
