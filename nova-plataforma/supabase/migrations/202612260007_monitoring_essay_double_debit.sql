CREATE OR REPLACE FUNCTION public.monitoring_essay_credit_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare token uuid; student uuid;
begin
 if new.status='booked' and (tg_op='INSERT' or old.status<>'booked') then
  student:=new.booked_by; token:=coalesce(new.booking_token,new.id);
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(student::text,3));
  -- The ledger (not another booked row) is the authority for a charge.
  if exists(select 1 from public.essay_credit_transactions where student_id=student and idempotency_key='monitoring-essay-refund:'||token and amount_delta=1) then
   raise exception 'Este agendamento já foi cancelado. Selecione outro horário.';
  end if;
  if not exists(select 1 from public.essay_credit_transactions where student_id=student and idempotency_key='monitoring-essay-debit:'||token and amount_delta=-1) then
   if (select coalesce(sum(amount_delta),0) from public.essay_credit_transactions where student_id=student)<1 then raise exception 'Crédito de correção de redação insuficiente.'; end if;
   insert into public.essay_credit_transactions(student_id,transaction_type,amount_delta,description,idempotency_key,created_by)
   values(student,'debit',-1,'Correção de redação por monitoria','monitoring-essay-debit:'||token,auth.uid());
  end if;
 elsif tg_op='UPDATE' and old.status='booked' and new.status='cancelled' and old.starts_at>now() then
  student:=old.booked_by; token:=coalesce(old.booking_token,old.id);
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(student::text,3));
  if exists(select 1 from public.essay_credit_transactions where student_id=student and idempotency_key='monitoring-essay-debit:'||token and amount_delta=-1)
  and not exists(select 1 from public.monitoring_availability_slots s where s.id<>old.id and s.status='booked' and s.booked_by=student and coalesce(s.booking_token,s.id)=token) then
   insert into public.essay_credit_transactions(student_id,transaction_type,amount_delta,description,idempotency_key,created_by)
   values(student,'refund',1,'Estorno da correção por monitoria cancelada','monitoring-essay-refund:'||token,auth.uid()) on conflict(idempotency_key) do nothing;
  end if;
 end if;
 return new;
end; $function$
;
revoke all on function public.monitoring_essay_credit_guard() from public,anon,authenticated;

