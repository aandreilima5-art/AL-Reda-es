begin;

-- The authenticated corrector can cancel only an essay in the shared queue
-- or currently assigned to them. The original debit and audit row are retained.
create or replace function public.apply_essay_cancellation(target_request uuid,target_reason text,retained_essay_id uuid default null)
returns integer language plpgsql security definer set search_path='' as $$
declare
  r public.essay_cancellation_requests%rowtype;
  e public.essays%rowtype;
  debit_id uuid;
  refund_id uuid;
  previous_correction boolean;
  amount_refunded integer:=0;
begin
  if auth.uid() is null or not (public.is_admin() or public.is_corrector_account(auth.uid())) then
    raise exception 'Acesso exclusivo para profissionais autorizados.';
  end if;
  select * into r from public.essay_cancellation_requests where id=target_request;
  if not found then raise exception 'Solicitação não encontrada.'; end if;
  select * into e from public.essays where id=r.essay_id for update;
  select * into r from public.essay_cancellation_requests where id=target_request for update;
  if not public.is_admin() and (e.student_id=auth.uid() or not (
    public.is_assigned_corrector(e.id) or (e.status='submitted' and not exists(
      select 1 from public.essay_assignments a where a.essay_id=e.id and a.status='active')))) then
    raise exception 'Você não pode cancelar este envio.';
  end if;
  if r.status='approved' then return 0; end if;
  if r.status<>'pending' or e.submission_count<>r.submission_attempt or e.status not in ('submitted','assigned','in_review') then
    raise exception 'Esta tentativa não está mais disponível para cancelamento.';
  end if;
  perform 1 from public.essay_assignments where essay_id=e.id and status='active' for update;
  -- Never reverse a delivered correction or recorded professional earnings.
  if exists(select 1 from public.essay_corrections c join public.essay_assignments a on a.id=c.assignment_id
    where c.essay_id=e.id and c.status='completed' and (a.assigned_at>=e.submitted_at or c.completed_at>=e.submitted_at or a.status='active')) then
    raise exception 'Esta correção já foi concluída. O estorno automático não está disponível.';
  end if;
  select exists(select 1 from public.essay_corrections c where c.essay_id=e.id and c.status='completed') into previous_correction;
  select t.id into debit_id from public.essay_credit_transactions t where t.student_id=e.student_id and t.essay_id=e.id
    and t.transaction_type='debit' and t.amount_delta=-1
    and t.idempotency_key='essay:'||e.id::text||':submission:'||r.submission_attempt::text;
  if not found then raise exception 'Débito original não encontrado. Nenhum crédito foi alterado.'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(e.student_id::text,3));
  insert into public.essay_credit_transactions(student_id,transaction_type,amount_delta,description,essay_id,idempotency_key,created_by)
  values(e.student_id,'refund',1,'Estorno de envio de redação — tentativa '||r.submission_attempt::text,e.id,'essay-refund:'||debit_id::text,auth.uid())
  on conflict(idempotency_key) do nothing returning id into refund_id;
  if refund_id is not null then
    amount_refunded:=1;
  else
    select id into refund_id from public.essay_credit_transactions
      where idempotency_key='essay-refund:'||debit_id::text and student_id=e.student_id and essay_id=e.id and transaction_type='refund' and amount_delta=1;
    if not found then raise exception 'Conflito no registro de estorno. Nenhum crédito foi alterado.'; end if;
  end if;
  update public.essay_assignments set status='cancelled',cancelled_at=now() where essay_id=e.id and status='active';
  update public.essays set status=case when previous_correction then 'returned'::public.essay_status else 'cancelled'::public.essay_status end where id=e.id;
  update public.essay_cancellation_requests set status='approved',decided_by=auth.uid(),decided_at=now(),
    decision_reason=nullif(btrim(coalesce(target_reason,'')),''),refund_transaction_id=refund_id,kept_essay_id=retained_essay_id
    where id=r.id;
  return amount_refunded;
end $$;

create or replace function public.corrector_cancel_essay(target_essay_id uuid,target_reason text)
returns integer language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid();
  e public.essays%rowtype;
  request_id uuid;
begin
  if actor is null or not (public.is_admin() or public.is_corrector_account(actor)) then
    raise exception 'Acesso exclusivo para profissionais autorizados.';
  end if;
  if char_length(btrim(coalesce(target_reason,''))) not between 5 and 1000 then
    raise exception 'Informe o motivo do cancelamento (5 a 1000 caracteres).';
  end if;
  select * into e from public.essays where id=target_essay_id for update;
  if not found then raise exception 'Envio não encontrado.'; end if;
  if exists(select 1 from public.essay_cancellation_requests
    where essay_id=e.id and submission_attempt=e.submission_count and status='approved'
      and (decided_by=actor or requested_by=actor or public.is_admin())) then
    return 0;
  end if;
  -- Reuse the existing authorization, original-debit and attempt checks.
  request_id:=public.request_essay_cancellation(e.id,target_reason);
  return public.apply_essay_cancellation(request_id,btrim(target_reason));
end $$;

-- An already-open correction cannot complete after another request has
-- cancelled its assignment. Serialize this check on the same essay lock.
create or replace function public.guard_essay_cancellation_completion()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.status='completed' and (tg_op='INSERT' or old.status is distinct from new.status) then
    perform 1 from public.essays where id=new.essay_id for update;
    if not exists(select 1 from public.essay_assignments a
      where a.id=new.assignment_id and a.essay_id=new.essay_id and a.status='active') then
      raise exception 'Esta atribuição não está mais ativa.';
    end if;
    if exists(select 1 from public.essay_cancellation_requests r join public.essays e on e.id=r.essay_id
      where e.id=new.essay_id and r.submission_attempt=e.submission_count and r.status='pending') then
      raise exception 'Há uma solicitação de cancelamento pendente.';
    end if;
  end if;
  return new;
end $$;

-- Keep the private application function inaccessible from the API directly.
revoke all on function public.apply_essay_cancellation(uuid,text,uuid) from public,anon,authenticated;
revoke all on function public.corrector_cancel_essay(uuid,text) from public,anon,authenticated;
grant execute on function public.corrector_cancel_essay(uuid,text) to authenticated;

-- Correctors can see their own completed cancellation records even if another
-- professional originally requested the cancellation; admins see all records.
drop policy if exists essay_cancel_read on public.essay_cancellation_requests;
create policy essay_cancel_read on public.essay_cancellation_requests for select to authenticated
using (public.is_admin() or (public.is_corrector_account(auth.uid()) and (
  requested_by=auth.uid() or decided_by=auth.uid() or public.is_assigned_corrector(essay_id))));
commit;
