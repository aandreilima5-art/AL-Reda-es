-- Keep essay and assignment lifecycle synchronized with correction progress.
begin;

create function public.sync_essay_after_correction()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'in_progress'::public.correction_status then
    update public.essays
      set status = 'in_review'::public.essay_status
      where id = new.essay_id
        and status in ('assigned'::public.essay_status, 'submitted'::public.essay_status);
  elsif new.status = 'completed'::public.correction_status then
    update public.essays
      set status = 'returned'::public.essay_status
      where id = new.essay_id;
    update public.essay_assignments
      set status = 'completed'::public.assignment_status,
          completed_at = coalesce(new.completed_at, now())
      where id = new.assignment_id
        and status = 'active'::public.assignment_status;
  end if;
  return new;
end;
$$;

create trigger essay_correction_sync_lifecycle
after insert or update of status on public.essay_corrections
for each row execute function public.sync_essay_after_correction();

revoke all on function public.sync_essay_after_correction() from public, anon, authenticated;

commit;
