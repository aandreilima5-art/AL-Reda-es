begin;
-- Account link is explicit: never match names to financial records.
alter table public.finance_people
 add column if not exists profile_id uuid references public.profiles(id) on delete set null,
 add column if not exists has_productivity boolean not null default false,
 add column if not exists mentor_rate numeric(10,2) not null default 60 check(mentor_rate>=0),
 add column if not exists monitoring_rate numeric(10,2) not null default 15 check(monitoring_rate>=0),
 add column if not exists doubt_rate numeric(10,2) not null default 0 check(doubt_rate>=0),
 add column if not exists interactive_rate numeric(10,2) not null default 0 check(interactive_rate>=0),
 add column if not exists performance_rate numeric(10,2) not null default 0 check(performance_rate>=0);
create unique index if not exists finance_people_profile_unique on public.finance_people(profile_id) where profile_id is not null;
alter table public.finance_monthly_obligations
 add column if not exists approved_at timestamptz,
 add column if not exists approved_by uuid references public.profiles(id) on delete restrict,
 add column if not exists fixed_snapshot numeric(14,2),
 add column if not exists productivity_snapshot jsonb,
 add column if not exists approval_note text;
alter table public.corrector_earnings
 add column if not exists payroll_obligation_id uuid references public.finance_monthly_obligations(id) on delete restrict;
create index if not exists corrector_earnings_payroll_idx on public.corrector_earnings(payroll_obligation_id);
-- Corrections were previously readable by their owner through the public API.
-- Keep administrative reads, but remove collaborator and direct client updates.
drop policy if exists corrector_earnings_read_owner_admin on public.corrector_earnings;
create policy corrector_earnings_admin_read on public.corrector_earnings for select to authenticated using(public.is_admin());
drop policy if exists corrector_earnings_admin_update on public.corrector_earnings;
revoke update on public.corrector_earnings from authenticated,anon;
grant select,update on public.corrector_earnings to service_role;

-- Only invoked by the server after PIN authorization. All counts use Recife competence.
create or replace function public.finance_productivity(p_person uuid,p_period date)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare p public.finance_people%rowtype; start_ts timestamptz; end_ts timestamptz;
 c bigint; c_pending bigint; c_amount numeric; c_ids jsonb; m bigint; a bigint; d bigint; sd bigint; i bigint; v bigint; estimated numeric;
begin
 if p_period is null or extract(day from p_period)<>1 then raise exception 'Competência inválida'; end if;
 select * into p from public.finance_people where id=p_person;
 if not found then raise exception 'Colaborador não encontrado'; end if;
 start_ts:=p_period::timestamp at time zone 'America/Recife';
 end_ts:=(p_period+interval '1 month')::timestamp at time zone 'America/Recife';
 select count(*),count(*) filter(where e.paid_at is null and e.payroll_obligation_id is null),
 coalesce(sum(e.amount_snapshot) filter(where e.paid_at is null and e.payroll_obligation_id is null),0),
 coalesce(jsonb_agg(e.id order by e.id) filter(where e.paid_at is null and e.payroll_obligation_id is null),'[]'::jsonb)
 into c,c_pending,c_amount,c_ids from public.corrector_earnings e
 where e.corrector_id=p.profile_id and e.earned_at>=start_ts and e.earned_at<end_ts;
 select count(distinct e.student_id) into m from public.mentorship_enrollments e
 where e.mentor_id=p.profile_id and e.status in ('active','completed') and coalesce(e.starts_at,e.created_at)<least(end_ts,now())
 and (e.ends_at is null or e.ends_at>start_ts);
 select count(*) into a from public.monitoring_availability_slots s
 where s.created_by=p.profile_id and s.status='booked' and s.ends_at<=now() and s.starts_at>=start_ts and s.starts_at<end_ts
 and exists(select 1 from public.pedagogical_notes n where n.booking_id=s.id and n.monitoring_report);
 select count(*) into d from public.student_general_questions q
 where q.answered_by=p.profile_id and q.status='answered' and q.answered_at>=start_ts and q.answered_at<end_ts;
 select count(*) into sd from public.interactive_monitoring_questions q join public.interactive_monitoring_sessions s on s.id=q.session_id
 where s.created_by=p.profile_id and q.status='answered' and q.answered_at>=start_ts and q.answered_at<end_ts;
 select count(*) into i from public.interactive_monitoring_sessions s
 where s.created_by=p.profile_id and s.status='completed' and s.starts_at>=start_ts and s.starts_at<end_ts;
 select (select count(*) from public.accompaniment_bookings b where b.monitor_id=p.profile_id and b.status='completed' and b.updated_at>=start_ts and b.updated_at<end_ts)
 +(select count(*) from public.simulado_sheet_requests r where r.reviewed_by=p.profile_id and r.status='completed' and r.reviewed_at>=start_ts and r.reviewed_at<end_ts) into v;
 estimated:=c_amount+case when p.has_productivity then m*p.mentor_rate+a*p.monitoring_rate+(d+sd)*p.doubt_rate+i*p.interactive_rate+v*p.performance_rate else 0 end;
 return jsonb_build_object('corrections',c,'pending_corrections',c_pending,'correction_amount',c_amount,'correction_ids',c_ids,'students',m,'monitoring',a,
 'general_doubts',d,'session_doubts',sd,'interactive_sessions',i,'performance',v,'estimated',estimated,
 'mentor_amount',case when p.has_productivity then m*p.mentor_rate else 0 end,'monitoring_amount',case when p.has_productivity then a*p.monitoring_rate else 0 end,
 'doubt_amount',case when p.has_productivity then (d+sd)*p.doubt_rate else 0 end,'interactive_amount',case when p.has_productivity then i*p.interactive_rate else 0 end,
 'performance_amount',case when p.has_productivity then v*p.performance_rate else 0 end);
end; $$;
revoke all on function public.finance_productivity(uuid,date) from public,anon,authenticated;
grant execute on function public.finance_productivity(uuid,date) to service_role;

create or replace function public.finance_payroll_activity(p_period date)
returns table(person_id uuid,activity jsonb) language sql stable security invoker set search_path='' as $$
 select p.id,public.finance_productivity(p.id,p_period) from public.finance_people p where p.person_kind<>'partner' and p.profile_id is not null;
$$;
revoke all on function public.finance_payroll_activity(date) from public,anon,authenticated;
grant execute on function public.finance_payroll_activity(date) to service_role;

-- Approval freezes the full amount and links existing correction earnings, so they are
-- not added to expenses or cash movements a second time. No payment occurs here.
create or replace function public.finance_approve_payroll(p_person uuid,p_period date,p_variable numeric,p_note text,p_expected jsonb,p_actor uuid)
returns uuid language plpgsql security invoker set search_path='' as $$
declare p public.finance_people%rowtype; o public.finance_monthly_obligations%rowtype; a jsonb; fixed numeric; result uuid;
begin
 perform pg_advisory_xact_lock(204902::bigint);
 if not exists(select 1 from public.profiles where id=p_actor and role='admin') then raise exception 'Sem autorização'; end if;
 if p_period is null or extract(day from p_period)<>1 or p_period>date_trunc('month',now() at time zone 'America/Recife')::date or p_variable is null or p_variable<0 or p_variable>999999999 or length(coalesce(p_note,''))>500 then raise exception 'Dados inválidos'; end if;
 if exists(select 1 from public.finance_monthly_closings where period=p_period) then raise exception 'Mês fechado'; end if;
 select * into p from public.finance_people where id=p_person and is_active and person_kind<>'partner' for update;
 if not found then raise exception 'Colaborador inválido'; end if;
 select * into o from public.finance_monthly_obligations where person_id=p_person and period=p_period and kind='salary' for update;
 if o.paid_at is not null or o.approved_at is not null then raise exception 'Folha já aprovada ou paga'; end if;
 a:=public.finance_productivity(p_person,p_period);
 if a is distinct from p_expected then raise exception 'A produção mudou; atualize a página'; end if;
 if (p.has_productivity or (a->>'pending_corrections')::bigint>0 or p_variable>0) and (p_period+interval '1 month')::date>(now() at time zone 'America/Recife')::date then raise exception 'Aguarde o fim da competência para aprovar produtividade'; end if;
 if p_variable<>(a->>'estimated')::numeric and length(btrim(coalesce(p_note,'')))<3 then raise exception 'Justifique o ajuste'; end if;
 fixed:=coalesce(o.amount,p.monthly_salary);
 insert into public.finance_monthly_obligations(period,person_id,name_snapshot,kind,amount,cash_center,approved_at,approved_by,fixed_snapshot,productivity_snapshot,approval_note)
 values(p_period,p_person,p.display_name,'salary',fixed+p_variable,p.cash_center,now(),p_actor,fixed,a||jsonb_build_object('approved_variable',p_variable,'profile_id',p.profile_id),nullif(btrim(p_note),''))
 on conflict(period,person_id,kind) do update set amount=excluded.amount,approved_at=excluded.approved_at,approved_by=excluded.approved_by,fixed_snapshot=excluded.fixed_snapshot,productivity_snapshot=excluded.productivity_snapshot,approval_note=excluded.approval_note
 returning id into result;
 update public.corrector_earnings set payroll_obligation_id=result
 where id in(select value::uuid from jsonb_array_elements_text(a->'correction_ids')) and paid_at is null and payroll_obligation_id is null;
 if (select count(*) from public.corrector_earnings where payroll_obligation_id=result)<>(a->>'pending_corrections')::bigint then raise exception 'Lançamentos alterados; atualize a página'; end if;
 return result;
end; $$;
revoke all on function public.finance_approve_payroll(uuid,date,numeric,text,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.finance_approve_payroll(uuid,date,numeric,text,jsonb,uuid) to service_role;

-- Reopen an unpaid approval without erasing any correction activity.
create or replace function public.finance_reopen_payroll(p_obligation uuid,p_actor uuid)
returns void language plpgsql security invoker set search_path='' as $$
begin
 perform pg_advisory_xact_lock(204902::bigint);
 if not exists(select 1 from public.profiles where id=p_actor and role='admin') then raise exception 'Sem autorização'; end if;
 if not exists(select 1 from public.finance_monthly_obligations o where o.id=p_obligation and o.kind='salary' and o.paid_at is null and o.approved_at is not null and not exists(select 1 from public.finance_monthly_closings c where c.period=o.period)) then raise exception 'Folha indisponível'; end if;
 update public.corrector_earnings set payroll_obligation_id=null where payroll_obligation_id=p_obligation and paid_at is null;
 update public.finance_monthly_obligations set amount=fixed_snapshot,approved_at=null,approved_by=null,fixed_snapshot=null,productivity_snapshot=null,approval_note=null where id=p_obligation;
end; $$;
revoke all on function public.finance_reopen_payroll(uuid,uuid) from public,anon,authenticated;
grant execute on function public.finance_reopen_payroll(uuid,uuid) to service_role;

-- One atomic payment record. This does not transfer funds.
create or replace function public.finance_confirm_consolidated(p_obligation uuid,p_paid_at timestamptz,p_reference text,p_actor uuid)
returns void language plpgsql security invoker set search_path='' as $$
declare o public.finance_monthly_obligations%rowtype; p public.finance_people%rowtype; a jsonb;
begin
 perform pg_advisory_xact_lock(204902::bigint);
 if not exists(select 1 from public.profiles where id=p_actor and role='admin') then raise exception 'Sem autorização'; end if;
 if p_paid_at is null or p_paid_at>now() or length(coalesce(p_reference,''))>160 then raise exception 'Data ou referência inválida'; end if;
 select * into o from public.finance_monthly_obligations where id=p_obligation for update;
 if not found or o.paid_at is not null then raise exception 'Pagamento indisponível'; end if;
 if o.kind='salary' then
  select * into p from public.finance_people where id=o.person_id for update;
  a:=public.finance_productivity(p.id,o.period);
  if o.approved_at is null and (p.has_productivity or (a->>'pending_corrections')::bigint>0) then raise exception 'Aprove a produtividade antes de pagar'; end if;
  if o.approved_at is not null and ((a->>'pending_corrections')::bigint>0 or p.profile_id is distinct from (o.productivity_snapshot->>'profile_id')::uuid or (a - array['correction_ids','pending_corrections','correction_amount','estimated']) is distinct from (o.productivity_snapshot - array['correction_ids','pending_corrections','correction_amount','estimated','approved_variable','profile_id'])) then raise exception 'Há novos lançamentos ou vínculo alterado. Reabra e confira a folha'; end if;
  update public.corrector_earnings set paid_at=p_paid_at,paid_by=p_actor,payment_reference=nullif(btrim(p_reference),'') where payroll_obligation_id=o.id and paid_at is null;
 end if;
 update public.finance_monthly_obligations set paid_at=p_paid_at,paid_by=p_actor,payment_reference=nullif(btrim(p_reference),'') where id=o.id;
end; $$;
revoke all on function public.finance_confirm_consolidated(uuid,timestamptz,text,uuid) from public,anon,authenticated;
grant execute on function public.finance_confirm_consolidated(uuid,timestamptz,text,uuid) to service_role;
CREATE OR REPLACE FUNCTION public.finance_period_totals(target_period date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare finish date; start_ts timestamptz; end_ts timestamptz; sales numeric; income numeric; expenses numeric; fixed_due numeric; fixed_paid numeric; wages numeric; wages_paid numeric; corrector_due numeric; corrector_paid numeric; payouts numeric; cash_paid numeric;
begin
 if target_period is null or extract(day from target_period)<>1 then raise exception 'Competência inválida.'; end if;
 finish:=(target_period+interval '1 month')::date;
 start_ts:=target_period::timestamp at time zone 'America/Recife'; end_ts:=finish::timestamp at time zone 'America/Recife';
 select coalesce(sum(amount),0) into sales from public.billing_payments where status::text='paid' and paid_at>=start_ts and paid_at<end_ts;
 select coalesce(sum(amount) filter(where direction='income'),0),coalesce(sum(amount) filter(where direction='expense'),0) into income,expenses from public.finance_cash_entries where voided_at is null and entry_date>=target_period and entry_date<finish;
 select coalesce(sum(amount),0) into fixed_due from public.finance_fixed_expense_months where period=target_period;
 select coalesce(sum(amount),0) into fixed_paid from public.finance_fixed_expense_months where paid_at>=start_ts and paid_at<end_ts;
 select coalesce(sum(amount) filter(where kind='salary'),0),coalesce(sum(amount) filter(where kind='salary' and paid_at is not null),0),coalesce(sum(amount) filter(where kind='profit_share'),0) into wages,wages_paid,payouts from public.finance_monthly_obligations where period=target_period;
 select coalesce(sum(amount_snapshot),0) into corrector_due from public.corrector_earnings where payroll_obligation_id is null and earned_at>=start_ts and earned_at<end_ts;
 select coalesce(sum(amount_snapshot),0) into corrector_paid from public.corrector_earnings where payroll_obligation_id is null and paid_at>=start_ts and paid_at<end_ts;
 select coalesce(sum(amount),0) into cash_paid from public.finance_monthly_obligations where paid_at>=start_ts and paid_at<end_ts;
 return jsonb_build_object('sales',sales,'income',income,'expenses',expenses+fixed_due,'manual_expenses',expenses,'fixed_due',fixed_due,'fixed_paid',fixed_paid,'wages',wages,'wages_paid',wages_paid,'corrector_due',corrector_due,'corrector_paid',corrector_paid,'payouts',payouts,'cash_paid',cash_paid,'result',sales+income-expenses-fixed_due-wages-corrector_due,'cash_change',sales+income-expenses-fixed_paid-corrector_paid-cash_paid);
end; $function$
;
CREATE OR REPLACE FUNCTION public.finance_cash_balance()
 RETURNS numeric
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare cfg public.finance_settings%rowtype; start_ts timestamptz; sales numeric; movement numeric; corrector_paid numeric; paid numeric; fixed_paid numeric;
begin
 select * into cfg from public.finance_settings where singleton;
 if not found then return null; end if;
 start_ts:=cfg.opening_date::timestamp at time zone 'America/Recife';
 select coalesce(sum(amount),0) into sales from public.billing_payments where status::text='paid' and paid_at>=start_ts and paid_at<=now();
 select coalesce(sum(case when direction='income' then amount else -amount end),0) into movement from public.finance_cash_entries where voided_at is null and entry_date>=cfg.opening_date and entry_date<=(now() at time zone 'America/Recife')::date;
 select coalesce(sum(amount_snapshot),0) into corrector_paid from public.corrector_earnings where payroll_obligation_id is null and paid_at>=start_ts and paid_at<=now();
 select coalesce(sum(amount),0) into paid from public.finance_monthly_obligations where paid_at>=start_ts and paid_at<=now();
 select coalesce(sum(amount),0) into fixed_paid from public.finance_fixed_expense_months where paid_at>=start_ts and paid_at<=now();
 return cfg.opening_balance+sales+movement-corrector_paid-paid-fixed_paid;
end; $function$
;
CREATE OR REPLACE FUNCTION public.finance_corrector_summary(target_period date)
 RETURNS TABLE(corrector_id uuid, display_name text, total numeric, paid numeric, pending numeric, corrections bigint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select
    e.corrector_id,
    coalesce(nullif(btrim(p.full_name),''),'Corretor'),
    coalesce(sum(e.amount_snapshot),0),
    coalesce(sum(e.amount_snapshot) filter(
      where e.paid_at is not null
    ),0),
    coalesce(sum(e.amount_snapshot) filter(
      where e.paid_at is null
    ),0),
    count(*)
  from public.corrector_earnings e
  left join public.profiles p
    on p.id=e.corrector_id
  where e.payroll_obligation_id is null and e.earned_at>=(
    target_period::timestamp at time zone 'America/Recife'
  )
  and e.earned_at<(
    ((target_period+interval '1 month')::date)::timestamp
      at time zone 'America/Recife'
  )
  group by e.corrector_id,p.full_name
  order by coalesce(sum(e.amount_snapshot),0) desc;
$function$
;
CREATE OR REPLACE FUNCTION public.finance_update_salary(obligation_id uuid, new_amount numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  changed uuid;
begin
  perform pg_advisory_xact_lock(204902::bigint);

  update public.finance_monthly_obligations o
  set amount=new_amount
  where o.id=obligation_id
    and o.kind='salary'
    and o.paid_at is null and o.approved_at is null
    and not exists(
      select 1
      from public.finance_monthly_closings c
      where c.period=o.period
    )
  returning o.id into changed;

  if changed is null then
    raise exception 'Remuneração indisponível, paga ou mês fechado.';
  end if;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.finance_close_month(target_period date, actor uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare totals jsonb; result_amount numeric; distributions numeric; distributable numeric;
begin
 perform pg_advisory_xact_lock(204902::bigint);
 perform pg_advisory_xact_lock(204901::bigint);
 if target_period is null or extract(day from target_period)<>1 or target_period>=date_trunc('month',now() at time zone 'America/Recife')::date then raise exception 'Feche somente meses encerrados.'; end if;
 if exists(select 1 from public.finance_monthly_closings c where c.period=target_period) then raise exception 'Mês já fechado.'; end if;
 if not exists(select 1 from public.finance_payroll_runs r where r.period=target_period) then raise exception 'Prepare o mês antes de fechar.'; end if;
 if exists(select 1 from public.finance_people p where p.is_active and p.monthly_salary>0 and not exists(select 1 from public.finance_monthly_obligations o where o.period=target_period and o.kind='salary' and o.person_id=p.id)) or exists(select 1 from public.finance_fixed_expenses e where e.is_active and e.start_period<=target_period and not exists(select 1 from public.finance_fixed_expense_months m where m.period=target_period and m.expense_id=e.id)) then raise exception 'Prepare os novos pagamentos antes de fechar.'; end if;
 if exists(select 1 from public.finance_people p where p.is_active and p.person_kind<>'partner' and p.has_productivity and not exists(select 1 from public.finance_monthly_obligations o where o.person_id=p.id and o.period=target_period and o.kind='salary' and o.approved_at is not null)) then raise exception 'Aprove a produtividade dos colaboradores antes de fechar.'; end if;
 if exists(select 1 from public.corrector_earnings e where e.earned_at>=(target_period::timestamp at time zone 'America/Recife') and e.earned_at<((target_period+interval '1 month')::timestamp at time zone 'America/Recife') and e.payroll_obligation_id is null and e.paid_at is null) then raise exception 'Há correções pendentes fora da folha consolidada.'; end if;
 totals:=public.finance_period_totals(target_period);
 result_amount:=(totals->>'result')::numeric; distributable:=greatest(result_amount,0);
 insert into public.finance_monthly_obligations(period,person_id,name_snapshot,kind,amount,percent_snapshot,cash_center)
 select target_period,p.id,p.display_name,'profit_share',trunc(distributable*p.profit_percent/100,2),p.profit_percent,'general' from public.finance_people p where p.is_active and p.profit_percent>0 and trunc(distributable*p.profit_percent/100,2)>0;
 select coalesce(sum(amount),0) into distributions from public.finance_monthly_obligations where period=target_period and kind='profit_share';
 insert into public.finance_monthly_closings(period,gross_sales,external_income,operating_expenses,salary_due,corrector_due,result_amount,distributed,retained,created_by)
 values(target_period,(totals->>'sales')::numeric,(totals->>'income')::numeric,(totals->>'expenses')::numeric,(totals->>'wages')::numeric,(totals->>'corrector_due')::numeric,result_amount,distributions,result_amount-distributions,actor);
end; $function$
;
commit;

