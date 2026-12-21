begin;

-- Keep all historical entries in the existing general cash center.
alter table public.finance_people add column if not exists person_kind text;
update public.finance_people set person_kind=case when profit_percent>0 and monthly_salary>0 then 'both' when profit_percent>0 then 'partner' else 'collaborator' end where person_kind is null;
alter table public.finance_people alter column person_kind set default 'collaborator';
alter table public.finance_people alter column person_kind set not null;
alter table public.finance_people drop constraint if exists finance_people_kind_check;
alter table public.finance_people add constraint finance_people_kind_check check(person_kind in ('collaborator','partner','both'));
alter table public.finance_people add column if not exists cash_center text not null default 'general' check(cash_center in ('general','mentorship'));
alter table public.finance_monthly_obligations add column if not exists cash_center text not null default 'general' check(cash_center in ('general','mentorship'));
alter table public.finance_cash_entries add column if not exists cash_center text not null default 'general' check(cash_center in ('general','mentorship'));
alter table public.finance_settings add column if not exists mentorship_opening_balance numeric(14,2) not null default 0 check(mentorship_opening_balance>=0);

create table if not exists public.finance_fixed_expenses (
 id uuid primary key default gen_random_uuid(),
 display_name text not null check(length(btrim(display_name)) between 2 and 120),
 monthly_amount numeric(14,2) not null check(monthly_amount>0),
 due_day integer not null check(due_day between 1 and 31),
 start_period date not null check(extract(day from start_period)=1),
 cash_center text not null default 'general' check(cash_center in ('general','mentorship')),
 is_active boolean not null default true,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table if not exists public.finance_fixed_expense_months (
 id uuid primary key default gen_random_uuid(),
 expense_id uuid not null references public.finance_fixed_expenses(id) on delete restrict,
 period date not null check(extract(day from period)=1),
 name_snapshot text not null,
 amount numeric(14,2) not null check(amount>=0),
 due_date date not null,
 cash_center text not null check(cash_center in ('general','mentorship')),
 paid_at timestamptz,
 paid_by uuid references public.profiles(id) on delete restrict,
 payment_reference text,
 created_at timestamptz not null default now(),
 unique(expense_id,period),
 check(due_date>=period and due_date<(period+interval '1 month')::date),
 check((paid_at is null and paid_by is null) or (paid_at is not null and paid_by is not null))
);
create index if not exists finance_fixed_expense_months_period_idx on public.finance_fixed_expense_months(period);
create index if not exists finance_fixed_expense_months_paid_idx on public.finance_fixed_expense_months(paid_at);
create table if not exists public.finance_cash_transfers (
 id uuid primary key default gen_random_uuid(),
 entry_date date not null,
 from_center text not null check(from_center in ('general','mentorship')),
 amount numeric(14,2) not null check(amount>0),
 description text not null check(length(btrim(description)) between 2 and 300),
 created_by uuid not null references public.profiles(id) on delete restrict,
 created_at timestamptz not null default now(),
 voided_at timestamptz,
 voided_by uuid references public.profiles(id) on delete restrict
);
create index if not exists finance_cash_transfers_date_idx on public.finance_cash_transfers(entry_date) where voided_at is null;
do $$ declare t text;
begin
 foreach t in array array['finance_fixed_expenses','finance_fixed_expense_months','finance_cash_transfers'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated',t);
  execute format('grant select,insert,update,delete on public.%I to service_role',t);
 end loop;
end; $$;

create or replace function public.finance_save_workspace_person(person_id uuid,person_name text,salary numeric,share numeric,active boolean,target_kind text,target_center text)
returns uuid language plpgsql security definer set search_path='' as $$
declare saved_id uuid;
begin
 if target_kind is null or target_kind not in ('collaborator','partner','both') or target_center is null or target_center not in ('general','mentorship') then raise exception 'Vínculo ou caixa inválido.'; end if;
 if (target_kind='collaborator' and share<>0) or (target_kind='partner' and salary<>0) then raise exception 'Use o vínculo combinado para salário e participação.'; end if;
 saved_id:=public.finance_save_person(person_id,person_name,salary,share,active);
 update public.finance_people set person_kind=target_kind,cash_center=target_center where id=saved_id;
 return saved_id;
end; $$;
revoke all on function public.finance_save_workspace_person(uuid,text,numeric,numeric,boolean,text,text) from public,anon,authenticated;
grant execute on function public.finance_save_workspace_person(uuid,text,numeric,numeric,boolean,text,text) to service_role;

create or replace function public.finance_save_fixed_expense(target_id uuid,expense_name text,expense_amount numeric,payment_day integer,first_period date,target_center text,enabled boolean)
returns uuid language plpgsql security definer set search_path='' as $$
declare saved_id uuid;
begin
 perform pg_advisory_xact_lock(204902::bigint);
 if expense_name is null or length(btrim(expense_name)) not between 2 and 120 or expense_amount is null or expense_amount<=0 or payment_day is null or payment_day not between 1 and 31 or first_period is null or extract(day from first_period)<>1 or target_center is null or target_center not in ('general','mentorship') or enabled is null then raise exception 'Dados da despesa inválidos.'; end if;
 if target_id is null then
  insert into public.finance_fixed_expenses(display_name,monthly_amount,due_day,start_period,cash_center,is_active) values(btrim(expense_name),expense_amount,payment_day,first_period,target_center,enabled) returning id into saved_id;
 else
  update public.finance_fixed_expenses set display_name=btrim(expense_name),monthly_amount=expense_amount,due_day=payment_day,start_period=first_period,cash_center=target_center,is_active=enabled,updated_at=now() where id=target_id returning id into saved_id;
  if saved_id is null then raise exception 'Despesa não encontrada.'; end if;
 end if;
 return saved_id;
end; $$;
revoke all on function public.finance_save_fixed_expense(uuid,text,numeric,integer,date,text,boolean) from public,anon,authenticated;
grant execute on function public.finance_save_fixed_expense(uuid,text,numeric,integer,date,text,boolean) to service_role;

-- Prepare monthly commitments once. Existing amounts, due dates and paid status are snapshots.
create or replace function public.finance_generate_payroll(target_period date,actor uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
 perform pg_advisory_xact_lock(204902::bigint);
 perform pg_advisory_xact_lock(204901::bigint);
 if target_period is null or extract(day from target_period)<>1 or target_period>date_trunc('month',now() at time zone 'America/Recife')::date then raise exception 'Competência inválida.'; end if;
 if exists(select 1 from public.finance_monthly_closings c where c.period=target_period) then raise exception 'Mês fechado.'; end if;
 insert into public.finance_payroll_runs(period,created_by) values(target_period,actor) on conflict(period) do nothing;
 insert into public.finance_monthly_obligations(period,person_id,name_snapshot,kind,amount,cash_center)
  select target_period,p.id,p.display_name,'salary',p.monthly_salary,p.cash_center from public.finance_people p where p.is_active and p.monthly_salary>0
  on conflict(period,person_id,kind) do nothing;
 insert into public.finance_fixed_expense_months(expense_id,period,name_snapshot,amount,due_date,cash_center)
  select e.id,target_period,e.display_name,e.monthly_amount,least(target_period+(e.due_day-1),(target_period+interval '1 month - 1 day')::date),e.cash_center
  from public.finance_fixed_expenses e where e.is_active and e.start_period<=target_period
  on conflict(expense_id,period) do nothing;
end; $$;

create or replace function public.finance_update_fixed_month(target_id uuid,new_amount numeric,new_due_date date)
returns void language plpgsql security definer set search_path='' as $$
declare changed uuid;
begin
 perform pg_advisory_xact_lock(204902::bigint);
 if new_amount is null or new_amount<0 or new_due_date is null then raise exception 'Valor ou data inválidos.'; end if;
 update public.finance_fixed_expense_months e set amount=new_amount,due_date=new_due_date where e.id=target_id and e.paid_at is null and date_trunc('month',new_due_date)::date=e.period and not exists(select 1 from public.finance_monthly_closings c where c.period=e.period) returning e.id into changed;
 if changed is null then raise exception 'Despesa não disponível para alteração.'; end if;
end; $$;
revoke all on function public.finance_update_fixed_month(uuid,numeric,date) from public,anon,authenticated;
grant execute on function public.finance_update_fixed_month(uuid,numeric,date) to service_role;

create or replace function public.finance_confirm_fixed_payment(target_id uuid,payment_day date,reference_text text,actor uuid)
returns void language plpgsql security definer set search_path='' as $$
declare changed uuid;
begin
 perform pg_advisory_xact_lock(204902::bigint);
 if payment_day is null or payment_day>(now() at time zone 'America/Recife')::date then raise exception 'Data de pagamento inválida.'; end if;
 update public.finance_fixed_expense_months e set paid_at=case when payment_day=(now() at time zone 'America/Recife')::date then now() else (payment_day+time '12:00') at time zone 'America/Recife' end,paid_by=actor,payment_reference=nullif(left(btrim(reference_text),160),'') where e.id=target_id and e.paid_at is null returning e.id into changed;
 if changed is null then raise exception 'Despesa já paga ou não encontrada.'; end if;
end; $$;
revoke all on function public.finance_confirm_fixed_payment(uuid,date,text,uuid) from public,anon,authenticated;
grant execute on function public.finance_confirm_fixed_payment(uuid,date,text,uuid) to service_role;

create or replace function public.finance_add_center_cash_entry(entry_day date,entry_direction text,entry_description text,entry_amount numeric,target_center text,actor uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare saved_id uuid;
begin
 if target_center is null or target_center not in ('general','mentorship') then raise exception 'Caixa inválido.'; end if;
 saved_id:=public.finance_add_cash_entry(entry_day,entry_direction,entry_description,entry_amount,actor);
 update public.finance_cash_entries set cash_center=target_center where id=saved_id;
 return saved_id;
end; $$;
revoke all on function public.finance_add_center_cash_entry(date,text,text,numeric,text,uuid) from public,anon,authenticated;
grant execute on function public.finance_add_center_cash_entry(date,text,text,numeric,text,uuid) to service_role;

create or replace function public.finance_add_cash_transfer(entry_day date,source_center text,entry_description text,entry_amount numeric,actor uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare saved_id uuid;
begin
 perform pg_advisory_xact_lock(204902::bigint);
 if entry_day is null or entry_day>(now() at time zone 'America/Recife')::date or exists(select 1 from public.finance_monthly_closings c where c.period=date_trunc('month',entry_day)::date) then raise exception 'Data inválida ou mês fechado.'; end if;
 insert into public.finance_cash_transfers(entry_date,from_center,description,amount,created_by) values(entry_day,source_center,btrim(entry_description),entry_amount,actor) returning id into saved_id;
 return saved_id;
end; $$;
revoke all on function public.finance_add_cash_transfer(date,text,text,numeric,uuid) from public,anon,authenticated;
grant execute on function public.finance_add_cash_transfer(date,text,text,numeric,uuid) to service_role;

create or replace function public.finance_void_cash_transfer(target_id uuid,actor uuid)
returns void language plpgsql security definer set search_path='' as $$
declare changed uuid;
begin
 perform pg_advisory_xact_lock(204902::bigint);
 update public.finance_cash_transfers e set voided_at=now(),voided_by=actor where e.id=target_id and e.voided_at is null and not exists(select 1 from public.finance_monthly_closings c where c.period=date_trunc('month',e.entry_date)::date) returning e.id into changed;
 if changed is null then raise exception 'Transferência indisponível ou mês fechado.'; end if;
end; $$;
revoke all on function public.finance_void_cash_transfer(uuid,uuid) from public,anon,authenticated;
grant execute on function public.finance_void_cash_transfer(uuid,uuid) to service_role;

-- Competence result includes recurring costs even before payment; cash only subtracts payments.
create or replace function public.finance_period_totals(target_period date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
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
 select coalesce(sum(amount_snapshot),0) into corrector_due from public.corrector_earnings where earned_at>=start_ts and earned_at<end_ts;
 select coalesce(sum(amount_snapshot),0) into corrector_paid from public.corrector_earnings where paid_at>=start_ts and paid_at<end_ts;
 select coalesce(sum(amount),0) into cash_paid from public.finance_monthly_obligations where paid_at>=start_ts and paid_at<end_ts;
 return jsonb_build_object('sales',sales,'income',income,'expenses',expenses+fixed_due,'manual_expenses',expenses,'fixed_due',fixed_due,'fixed_paid',fixed_paid,'wages',wages,'wages_paid',wages_paid,'corrector_due',corrector_due,'corrector_paid',corrector_paid,'payouts',payouts,'cash_paid',cash_paid,'result',sales+income-expenses-fixed_due-wages-corrector_due,'cash_change',sales+income-expenses-fixed_paid-corrector_paid-cash_paid);
end; $$;
create or replace function public.finance_cash_balance()
returns numeric language plpgsql stable security definer set search_path='' as $$
declare cfg public.finance_settings%rowtype; start_ts timestamptz; sales numeric; movement numeric; corrector_paid numeric; paid numeric; fixed_paid numeric;
begin
 select * into cfg from public.finance_settings where singleton;
 if not found then return null; end if;
 start_ts:=cfg.opening_date::timestamp at time zone 'America/Recife';
 select coalesce(sum(amount),0) into sales from public.billing_payments where status::text='paid' and paid_at>=start_ts and paid_at<=now();
 select coalesce(sum(case when direction='income' then amount else -amount end),0) into movement from public.finance_cash_entries where voided_at is null and entry_date>=cfg.opening_date and entry_date<=(now() at time zone 'America/Recife')::date;
 select coalesce(sum(amount_snapshot),0) into corrector_paid from public.corrector_earnings where paid_at>=start_ts and paid_at<=now();
 select coalesce(sum(amount),0) into paid from public.finance_monthly_obligations where paid_at>=start_ts and paid_at<=now();
 select coalesce(sum(amount),0) into fixed_paid from public.finance_fixed_expense_months where paid_at>=start_ts and paid_at<=now();
 return cfg.opening_balance+sales+movement-corrector_paid-paid-fixed_paid;
end; $$;

-- An internal cash allocation never counts as a new revenue or expense.
create or replace function public.finance_mentorship_cash_movement(range_start date,range_end date)
returns numeric language sql stable security definer set search_path='' as $$
 select
 (select coalesce(sum(case when direction='income' then amount else -amount end),0) from public.finance_cash_entries where cash_center='mentorship' and voided_at is null and entry_date>=range_start and entry_date<range_end)
 +(select coalesce(sum(case when from_center='general' then amount else -amount end),0) from public.finance_cash_transfers where voided_at is null and entry_date>=range_start and entry_date<range_end)
 -(select coalesce(sum(amount),0) from public.finance_monthly_obligations where cash_center='mentorship' and paid_at>=(range_start::timestamp at time zone 'America/Recife') and paid_at<(range_end::timestamp at time zone 'America/Recife') and paid_at<=now())
 -(select coalesce(sum(amount),0) from public.finance_fixed_expense_months where cash_center='mentorship' and paid_at>=(range_start::timestamp at time zone 'America/Recife') and paid_at<(range_end::timestamp at time zone 'America/Recife') and paid_at<=now());
$$;
revoke all on function public.finance_mentorship_cash_movement(date,date) from public,anon,authenticated;
grant execute on function public.finance_mentorship_cash_movement(date,date) to service_role;

create or replace function public.finance_cash_centers(target_period date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare cfg public.finance_settings%rowtype; total numeric; mentorship_balance numeric; mentor_change numeric; month_change numeric;
begin
 if target_period is null or extract(day from target_period)<>1 then raise exception 'Competência inválida.'; end if;
 total:=public.finance_cash_balance();
 select * into cfg from public.finance_settings where singleton;
 if found then mentorship_balance:=cfg.mentorship_opening_balance+public.finance_mentorship_cash_movement(cfg.opening_date,((now() at time zone 'America/Recife')::date+1)); end if;
 mentor_change:=public.finance_mentorship_cash_movement(target_period,(target_period+interval '1 month')::date);
 month_change:=(public.finance_period_totals(target_period)->>'cash_change')::numeric;
 return jsonb_build_object('total_balance',total,'general_balance',total-mentorship_balance,'mentorship_balance',mentorship_balance,'general_change',month_change-mentor_change,'mentorship_change',mentor_change);
end; $$;
revoke all on function public.finance_cash_centers(date) from public,anon,authenticated;
grant execute on function public.finance_cash_centers(date) to service_role;

-- Ensure newly registered obligations are prepared before a month is finalized.
create or replace function public.finance_close_month(target_period date,actor uuid)
returns void language plpgsql security definer set search_path='' as $$
declare totals jsonb; result_amount numeric; distributions numeric; distributable numeric;
begin
 perform pg_advisory_xact_lock(204902::bigint);
 perform pg_advisory_xact_lock(204901::bigint);
 if target_period is null or extract(day from target_period)<>1 or target_period>=date_trunc('month',now() at time zone 'America/Recife')::date then raise exception 'Feche somente meses encerrados.'; end if;
 if exists(select 1 from public.finance_monthly_closings c where c.period=target_period) then raise exception 'Mês já fechado.'; end if;
 if not exists(select 1 from public.finance_payroll_runs r where r.period=target_period) then raise exception 'Prepare o mês antes de fechar.'; end if;
 if exists(select 1 from public.finance_people p where p.is_active and p.monthly_salary>0 and not exists(select 1 from public.finance_monthly_obligations o where o.period=target_period and o.kind='salary' and o.person_id=p.id)) or exists(select 1 from public.finance_fixed_expenses e where e.is_active and e.start_period<=target_period and not exists(select 1 from public.finance_fixed_expense_months m where m.period=target_period and m.expense_id=e.id)) then raise exception 'Prepare os novos pagamentos antes de fechar.'; end if;
 totals:=public.finance_period_totals(target_period);
 result_amount:=(totals->>'result')::numeric; distributable:=greatest(result_amount,0);
 insert into public.finance_monthly_obligations(period,person_id,name_snapshot,kind,amount,percent_snapshot,cash_center)
 select target_period,p.id,p.display_name,'profit_share',trunc(distributable*p.profit_percent/100,2),p.profit_percent,'general' from public.finance_people p where p.is_active and p.profit_percent>0 and trunc(distributable*p.profit_percent/100,2)>0;
 select coalesce(sum(amount),0) into distributions from public.finance_monthly_obligations where period=target_period and kind='profit_share';
 insert into public.finance_monthly_closings(period,gross_sales,external_income,operating_expenses,salary_due,corrector_due,result_amount,distributed,retained,created_by)
 values(target_period,(totals->>'sales')::numeric,(totals->>'income')::numeric,(totals->>'expenses')::numeric,(totals->>'wages')::numeric,(totals->>'corrector_due')::numeric,result_amount,distributions,result_amount-distributions,actor);
end; $$;
commit;
