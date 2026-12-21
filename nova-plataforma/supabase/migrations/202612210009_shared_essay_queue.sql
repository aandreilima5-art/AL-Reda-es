-- Shared correction queue: assignment is created only when a corrector claims an essay.
begin;

-- Preserve the existing submission trigger and its credit/idempotency rules.
create or replace function public.submit_essay_to_queue(target_essay_id uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  actor uuid := auth.uid();
  selected_essay public.essays%rowtype;
begin
  if actor is null or not exists(select 1 from public.profiles p where p.id=actor and p.role='student') then
    raise exception 'Somente alunos podem enviar redações.';
  end if;
  select * into selected_essay from public.essays e
    where e.id=target_essay_id and e.student_id=actor for update;
  if not found then raise exception 'Redação não encontrada.'; end if;
  if selected_essay.status not in ('draft','returned') then
    raise exception 'Esta redação não pode ser enviada novamente neste momento.';
  end if;
  if nullif(btrim(selected_essay.submission_text),'') is null and selected_essay.storage_path is null then
    raise exception 'Inclua o texto ou um arquivo antes de enviar.';
  end if;
  if selected_essay.course_id is not null and not public.has_active_enrollment(selected_essay.course_id) then
    raise exception 'Você não possui matrícula ativa neste curso.';
  end if;
  if exists(select 1 from public.essay_assignments a where a.essay_id=target_essay_id and a.status='active') then
    raise exception 'Esta redação já está em atendimento.';
  end if;
  -- Existing trigger debits precisely one credit and timestamps the submission.
  update public.essays set status='submitted' where id=target_essay_id;
  return target_essay_id;
end $$;

-- Compatibility during a rolling deploy: old clients may still call this RPC.
-- Ignore the obsolete selection and submit to the same shared queue.
create or replace function public.submit_essay_with_corrector(target_essay_id uuid,target_corrector_id uuid)
returns uuid language plpgsql security definer set search_path='' as $$
begin
  return public.submit_essay_to_queue(target_essay_id);
end $$;

-- No student can assign a correction directly, even by calling the database API.
drop policy if exists essay_assignments_student_choose on public.essay_assignments;

-- Return only queue metadata, never the text, file path, or student's identity.
create or replace function public.list_shared_essay_queue()
returns table(essay_id uuid,title text,submitted_at timestamptz,course_title text,total_count bigint)
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not public.is_corrector_account(auth.uid()) then
    raise exception 'Acesso exclusivo para corretores habilitados.';
  end if;
  return query
    select e.id,e.title,e.submitted_at,c.title,count(*) over()
    from public.essays e left join public.courses c on c.id=e.course_id
    where e.status='submitted' and e.student_id<>auth.uid()
      and not exists(select 1 from public.essay_assignments a where a.essay_id=e.id and a.status='active')
    order by e.submitted_at asc,e.id asc limit 100;
end $$;

create index if not exists essays_shared_queue_order_idx
  on public.essays(submitted_at,id) where status='submitted';

-- Lock the essay first; the existing unique active-assignment index is a second
-- safeguard. Two simultaneous claim attempts cannot create two assignments.
create or replace function public.claim_shared_essay(target_essay_id uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid();
  selected_essay public.essays%rowtype;
  new_assignment uuid;
begin
  if actor is null or not public.is_public_corrector(actor) then
    raise exception 'Seu perfil de corretor não está disponível para assumir novas redações.';
  end if;
  select * into selected_essay from public.essays e where e.id=target_essay_id for update;
  if not found or selected_essay.student_id=actor or selected_essay.status<>'submitted'
    or exists(select 1 from public.essay_assignments a where a.essay_id=target_essay_id and a.status='active') then
    raise exception 'Esta redação não está mais disponível na fila.';
  end if;
  insert into public.essay_assignments(essay_id,corrector_id,status,assigned_by)
    values(target_essay_id,actor,'active',actor) returning id into new_assignment;
  update public.essays set status='assigned' where id=target_essay_id;
  return new_assignment;
end $$;

-- Free old student-selected assignments that have no saved correction. Preserve
-- everything already worked on and the complete audit trail. The submission date
-- and credit ledger are untouched (assigned -> submitted does not debit again).
-- Teacher/admin assignments and new self-claimed assignments remain unchanged.
with released as (
  update public.essay_assignments a set status='cancelled',cancelled_at=now()
  from public.essays e
  where a.essay_id=e.id and a.status='active' and a.assigned_by=e.student_id
    and e.status in ('assigned','submitted')
    and not exists(select 1 from public.essay_corrections c where c.assignment_id=a.id)
  returning a.essay_id
)
update public.essays e set status='submitted'
where e.id in (select essay_id from released);

revoke all on function public.submit_essay_to_queue(uuid), public.submit_essay_with_corrector(uuid,uuid),
  public.list_shared_essay_queue(), public.claim_shared_essay(uuid) from public,anon,authenticated;
grant execute on function public.submit_essay_to_queue(uuid),public.submit_essay_with_corrector(uuid,uuid),
  public.list_shared_essay_queue(),public.claim_shared_essay(uuid) to authenticated;

commit;
