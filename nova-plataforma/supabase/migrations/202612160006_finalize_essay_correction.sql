-- Keep essay, assignment and correction states synchronized.
-- The existing earnings trigger still validates and snapshots the corrector's rate.
begin;

create or replace function public.sync_essay_state_after_correction()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'completed'::public.correction_status then
    update public.essay_assignments
       set status = 'completed'::public.assignment_status,
           completed_at = coalesce(new.completed_at, now())
     where id = new.assignment_id
       and essay_id = new.essay_id
       and corrector_id = new.corrector_id
       and status = 'active'::public.assignment_status;

    if not found then
      raise exception 'A atribuição não está ativa; não foi possível concluir a redação.';
    end if;

    update public.essays
       set status = 'returned'::public.essay_status
     where id = new.essay_id;
  elsif new.status in (
    'draft'::public.correction_status,
    'in_progress'::public.correction_status
  ) then
    update public.essays
       set status = 'in_review'::public.essay_status
     where id = new.essay_id
       and status in (
         'submitted'::public.essay_status,
         'assigned'::public.essay_status,
         'in_review'::public.essay_status
       );
  end if;

  return new;
end;
$$;

drop trigger if exists essay_correction_sync_essay_state on public.essay_corrections;
create trigger essay_correction_sync_essay_state
after insert or update of status on public.essay_corrections
for each row
execute function public.sync_essay_state_after_correction();

-- Mentors with an active corrector profile may also receive essay assignments.
drop policy if exists essay_assignments_student_choose on public.essay_assignments;
create policy essay_assignments_student_choose
on public.essay_assignments for insert to authenticated
with check (
  public.is_essay_owner(essay_id)
  and status = 'active'::public.assignment_status
  and exists (
    select 1
      from public.essays e
      join public.corrector_profiles cp on cp.profile_id = corrector_id
      join public.profiles p on p.id = cp.profile_id
     where e.id = essay_id
       and e.status = 'submitted'::public.essay_status
       and cp.is_available = true
       and p.role in (
         'corrector'::public.app_role,
         'mentor'::public.app_role
       )
  )
);

revoke all on function public.sync_essay_state_after_correction() from public, anon, authenticated;

commit;
