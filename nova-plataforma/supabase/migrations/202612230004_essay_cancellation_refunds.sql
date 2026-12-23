begin;

-- Retain the submission, correction and immutable credit ledger for audit.
create table if not exists public.essay_cancellation_requests (
  id uuid primary key default gen_random_uuid(),
  essay_id uuid not null references public.essays(id) on delete restrict,
  submission_attempt integer not null check (submission_attempt>0),
  requested_by uuid not null references public.profiles(id),
  essay_title text not null,
  reason text not null check (char_length(btrim(reason)) between 5 and 1000),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  requested_at timestamptz not null default now(),
  decided_by uuid references public.profiles(id),
  decided_at timestamptz,
  decision_reason text,
  refund_transaction_id uuid references public.essay_credit_transactions(id),
  kept_essay_id uuid references public.essays(id),
  unique(refund_transaction_id)
);
alter table public.essay_cancellation_requests add column if not exists essay_title text not null default 'Redação';
create unique index if not exists essay_cancel_pending_idx
on public.essay_cancellation_requests(essay_id,submission_attempt) where status='pending';
create unique index if not exists essay_cancel_approved_idx
on public.essay_cancellation_requests(essay_id,submission_attempt) where status='approved';
alter table public.essay_cancellation_requests enable row level security;
drop policy if exists essay_cancel_read on public.essay_cancellation_requests;
create policy essay_cancel_read on public.essay_cancellation_requests for select to authenticated
using (public.is_admin() or (public.is_corrector_account(auth.uid()) and (requested_by=auth.uid() or public.is_assigned_corrector(essay_id))));
revoke all on public.essay_cancellation_requests from public,anon,authenticated;
grant select on public.essay_cancellation_requests to authenticated;

alter table public.essays add column if not exists submission_fingerprint text;

create or replace function public.request_essay_cancellation(target_essay_id uuid,target_reason text)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid();
  e public.essays%rowtype;
  request_id uuid;
begin
  if actor is null or not (public.is_admin() or public.is_corrector_account(actor)) then
    raise exception 'Acesso exclusivo para profissionais autorizados.';
  end if;
  select * into e from public.essays where id=target_essay_id for update;
  if not found then raise exception 'Envio não encontrado.'; end if;
  if not public.is_admin() and (e.student_id=actor or not (
      public.is_assigned_corrector(e.id) or (e.status='submitted' and not exists(
        select 1 from public.essay_assignments a where a.essay_id=e.id and a.status='active')))) then
    raise exception 'Você não pode cancelar este envio.';
  end if;
  if e.status not in ('submitted','assigned','in_review') or e.submission_count<1 then
    raise exception 'Somente envios em andamento com crédito debitado podem ser cancelados.';
  end if;
  if not exists(select 1 from public.essay_credit_transactions t where t.essay_id=e.id and t.student_id=e.student_id
      and t.transaction_type='debit' and t.amount_delta=-1
      and t.idempotency_key='essay:'||e.id::text||':submission:'||e.submission_count::text) then
    raise exception 'Não foi localizado o débito desta tentativa. Verifique a central de créditos.';
  end if;
  if char_length(btrim(coalesce(target_reason,''))) not between 5 and 1000 then
    raise exception 'Informe o motivo do cancelamento (5 a 1000 caracteres).';
  end if;
  select id into request_id from public.essay_cancellation_requests
    where essay_id=e.id and submission_attempt=e.submission_count and status='pending';
  if found then return request_id; end if;
  insert into public.essay_cancellation_requests(essay_id,submission_attempt,requested_by,essay_title,reason)
    values(e.id,e.submission_count,actor,e.title,btrim(target_reason)) returning id into request_id;
  return request_id;
end $$;

-- Internal transaction: lock the essay and request; refund only the original debit.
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
  if auth.uid() is null or not public.is_admin() then raise exception 'Acesso exclusivo da administração.'; end if;
  select * into r from public.essay_cancellation_requests where id=target_request;
  if not found then raise exception 'Solicitação não encontrada.'; end if;
  select * into e from public.essays where id=r.essay_id for update;
  select * into r from public.essay_cancellation_requests where id=target_request for update;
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

create or replace function public.admin_resolve_essay_cancellation(target_request uuid,approve boolean,target_reason text default '')
returns integer language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or not public.is_admin() then raise exception 'Acesso exclusivo da administração.'; end if;
  if approve then return public.apply_essay_cancellation(target_request,target_reason); end if;
  if char_length(btrim(coalesce(target_reason,''))) not between 5 and 1000 then raise exception 'Informe o motivo da recusa (5 a 1000 caracteres).'; end if;
  update public.essay_cancellation_requests set status='rejected',decided_by=auth.uid(),decided_at=now(),decision_reason=btrim(target_reason)
    where id=target_request and status='pending';
  if not found then raise exception 'A solicitação já foi decidida.'; end if;
  return 0;
end $$;

create or replace function public.admin_cancel_essay(target_essay_id uuid,target_reason text)
returns integer language plpgsql security definer set search_path='' as $$
declare e public.essays%rowtype; request_id uuid;
begin
  if auth.uid() is null or not public.is_admin() then raise exception 'Acesso exclusivo da administração.'; end if;
  select * into e from public.essays where id=target_essay_id for update;
  if not found then raise exception 'Envio não encontrado.'; end if;
  if exists(select 1 from public.essay_cancellation_requests where essay_id=e.id and submission_attempt=e.submission_count and status='approved') then return 0; end if;
  request_id:=public.request_essay_cancellation(e.id,target_reason);
  return public.apply_essay_cancellation(request_id,target_reason);
end $$;

create or replace function public.admin_cancel_duplicate_essays(keep_essay_id uuid,target_essay_ids uuid[],target_reason text)
returns integer language plpgsql security definer set search_path='' as $$
declare keeper public.essays%rowtype; e public.essays%rowtype; request_id uuid; refunded integer:=0; target_count integer;
begin
  if auth.uid() is null or not public.is_admin() then raise exception 'Acesso exclusivo da administração.'; end if;
  if coalesce(cardinality(target_essay_ids),0) not between 1 and 30 or keep_essay_id is null or keep_essay_id=any(target_essay_ids) then
    raise exception 'Escolha um envio para manter e até 30 duplicados para cancelar.';
  end if;
  select count(distinct x) into target_count from unnest(target_essay_ids) x;
  if target_count<>cardinality(target_essay_ids) then raise exception 'Seleção inválida.'; end if;
  perform 1 from public.essays where id=keep_essay_id or id=any(target_essay_ids) order by id for update;
  select * into keeper from public.essays where id=keep_essay_id;
  if not found or keeper.status not in ('submitted','assigned','in_review','returned')
    or exists(select 1 from public.essay_cancellation_requests where essay_id=keeper.id and submission_attempt=keeper.submission_count and status='pending') then
    raise exception 'O envio escolhido para manter não está disponível.';
  end if;
  if (select count(*) from public.essays where id=any(target_essay_ids))<>target_count then raise exception 'Um dos envios não foi encontrado.'; end if;
  for e in select * from public.essays where id=any(target_essay_ids) order by id loop
    if e.student_id<>keeper.student_id or lower(btrim(e.title))<>lower(btrim(keeper.title)) then
      raise exception 'Selecione apenas envios do mesmo aluno e título.';
    end if;
    if exists(select 1 from public.essay_cancellation_requests where essay_id=e.id and submission_attempt=e.submission_count and status='approved') then continue; end if;
    request_id:=public.request_essay_cancellation(e.id,target_reason);
    refunded:=refunded+public.apply_essay_cancellation(request_id,target_reason,keeper.id);
  end loop;
  return refunded;
end $$;

create or replace function public.admin_essay_duplicate_candidates()
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not public.is_admin() then raise exception 'Acesso exclusivo da administração.'; end if;
  return coalesce((select jsonb_agg(to_jsonb(g) order by g.latest desc) from (
    select e.student_id,coalesce(p.full_name,'Aluno sem nome') as student_name,lower(btrim(e.title)) as normalized_title,
      max(e.submitted_at) as latest,
      jsonb_agg(jsonb_build_object('id',e.id,'title',e.title,'status',e.status,'submitted_at',e.submitted_at,'storage_path',e.storage_path,
        'preview',left(e.submission_text,180),'pending',exists(select 1 from public.essay_cancellation_requests r where r.essay_id=e.id and r.submission_attempt=e.submission_count and r.status='pending'))
        order by e.submitted_at,e.id) as essays
    from public.essays e join public.profiles p on p.id=e.student_id
    where e.status in ('submitted','assigned','in_review','returned')
    group by e.student_id,p.full_name,lower(btrim(e.title))
    having count(*)>1 and bool_or(e.status in ('submitted','assigned','in_review'))
    order by max(e.submitted_at) desc limit 80
  ) g),'[]'::jsonb);
end $$;

-- Hold the current attempt while the administration reviews the request.
create or replace function public.guard_essay_cancellation_completion()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.status='completed' and (tg_op='INSERT' or old.status is distinct from new.status) then
    perform 1 from public.essays where id=new.essay_id for update;
    if exists(select 1 from public.essay_cancellation_requests r join public.essays e on e.id=r.essay_id
      where e.id=new.essay_id and r.submission_attempt=e.submission_count and r.status='pending') then
      raise exception 'Há uma solicitação de cancelamento pendente. Aguarde a decisão da administração.';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists essay_cancellation_completion_guard on public.essay_corrections;
create trigger essay_cancellation_completion_guard before insert or update of status on public.essay_corrections
for each row execute function public.guard_essay_cancellation_completion();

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
      and not exists(select 1 from public.essay_cancellation_requests r where r.essay_id=e.id and r.submission_attempt=e.submission_count and r.status='pending')
      and not exists(select 1 from public.essay_assignments a where a.essay_id=e.id and a.status='active')
    order by e.submitted_at asc,e.id asc limit 100;
end $$;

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
    or exists(select 1 from public.essay_cancellation_requests r where r.essay_id=selected_essay.id and r.submission_attempt=selected_essay.submission_count and r.status='pending')
    or exists(select 1 from public.essay_assignments a where a.essay_id=target_essay_id and a.status='active') then
    raise exception 'Esta redação não está mais disponível na fila.';
  end if;
  insert into public.essay_assignments(essay_id,corrector_id,status,assigned_by)
    values(target_essay_id,actor,'active',actor) returning id into new_assignment;
  update public.essays set status='assigned' where id=target_essay_id;
  return new_assignment;
end $$;


revoke all on function public.request_essay_cancellation(uuid,text), public.apply_essay_cancellation(uuid,text,uuid),
  public.admin_resolve_essay_cancellation(uuid,boolean,text), public.admin_cancel_essay(uuid,text),
  public.admin_cancel_duplicate_essays(uuid,uuid[],text), public.admin_essay_duplicate_candidates(),
  public.guard_essay_cancellation_completion(), public.list_shared_essay_queue(), public.claim_shared_essay(uuid) from public,anon,authenticated;
grant execute on function public.request_essay_cancellation(uuid,text),
  public.admin_resolve_essay_cancellation(uuid,boolean,text), public.admin_cancel_essay(uuid,text),
  public.admin_cancel_duplicate_essays(uuid,uuid[],text), public.admin_essay_duplicate_candidates(),
  public.list_shared_essay_queue(), public.claim_shared_essay(uuid) to authenticated;
commit;
