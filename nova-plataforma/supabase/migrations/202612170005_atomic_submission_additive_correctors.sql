-- Keep essay submission compatible with additive corrector permissions.
-- A student account may also be enabled as a corrector; its base role remains student.
begin;

create or replace function public.submit_essay_with_corrector(
  target_essay_id uuid,
  target_corrector_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_student_id uuid := (select auth.uid());
  selected_essay public.essays%rowtype;
  created_assignment_id uuid;
begin
  if current_student_id is null then
    raise exception 'É necessário entrar na plataforma.';
  end if;

  if not exists (
    select 1 from public.profiles p
    where p.id = current_student_id
      and p.role = 'student'::public.app_role
  ) then
    raise exception 'Somente alunos podem enviar redações.';
  end if;

  select * into selected_essay
  from public.essays e
  where e.id = target_essay_id
    and e.student_id = current_student_id
  for update;

  if not found then
    raise exception 'Redação não encontrada.';
  end if;

  if selected_essay.status not in (
    'draft'::public.essay_status,
    'returned'::public.essay_status
  ) then
    raise exception 'Esta redação não pode ser enviada novamente neste momento.';
  end if;

  if selected_essay.submission_text is null and selected_essay.storage_path is null then
    raise exception 'Inclua o texto ou um arquivo antes de enviar.';
  end if;

  -- Professional access is additive: do not require profiles.role = corrector.
  if not exists (
    select 1
    from public.corrector_profiles cp
    where cp.profile_id = target_corrector_id
      and cp.is_enabled = true
      and cp.is_available = true
  ) then
    raise exception 'O corretor escolhido não está disponível.';
  end if;

  -- This update invokes the existing BEFORE trigger, consuming one credit.
  update public.essays
  set status = 'submitted'::public.essay_status
  where id = target_essay_id;

  insert into public.essay_assignments (
    essay_id, corrector_id, status, assigned_by
  ) values (
    target_essay_id, target_corrector_id,
    'active'::public.assignment_status, current_student_id
  )
  returning id into created_assignment_id;

  update public.essays
  set status = 'assigned'::public.essay_status
  where id = target_essay_id;

  return created_assignment_id;
end;
$$;

revoke all on function public.submit_essay_with_corrector(uuid, uuid)
  from public, anon;
grant execute on function public.submit_essay_with_corrector(uuid, uuid)
  to authenticated;

commit;
