begin;

-- Private finance tables are not exposed to authenticated clients, including admins.
-- Only the server service role after the additional PIN gate may access them.
create table if not exists public.finance_access_attempts (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  window_started_at timestamptz not null default now(),
  attempts integer not null default 0
);
create table if not exists public.finance_access_sessions (
  token_hash text primary key,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  expires_at timestamptz not null
);
create index if not exists finance_access_sessions_profile_idx on public.finance_access_sessions(profile_id,expires_at);
create table if not exists public.finance_settings (
  singleton boolean primary key default true check(singleton),
  opening_date date not null,
  opening_balance numeric(14,2) not null,
  updated_at timestamptz not null default now()
);
create table if not exists public.finance_people (
  id uuid primary key default gen_random_uuid(),
  display_name text not null check(length(btrim(display_name)) between 2 and 120),
  monthly_salary numeric(14,2) not null default 0 check(monthly_salary>=0),
  profit_percent numeric(5,2) not null default 0 check(profit_percent between 0 and 100),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.finance_cash_entries (
  id uuid primary key default gen_random_uuid(),
  direction text not null check(direction in ('income','expense')),
  entry_date date not null,
  description text not null check(length(btrim(description)) between 2 and 300),
  amount numeric(14,2) not null check(amount>0),
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  voided_at timestamptz,
  voided_by uuid references public.profiles(id) on delete restrict
);
create index if not exists finance_cash_entries_date_idx on public.finance_cash_entries(entry_date) where voided_at is null;
create table if not exists public.finance_payroll_runs (
  period date primary key check(extract(day from period)=1),
  created_at timestamptz not null default now(),
  created_by uuid not null references public.profiles(id) on delete restrict
);
create table if not exists public.finance_monthly_obligations (
  id uuid primary key default gen_random_uuid(),
  period date not null check(extract(day from period)=1),
  person_id uuid not null references public.finance_people(id) on delete restrict,
  name_snapshot text not null,
  kind text not null check(kind in ('salary','profit_share')),
  amount numeric(14,2) not null check(amount>=0),
  percent_snapshot numeric(5,2),
  paid_at timestamptz,
  paid_by uuid references public.profiles(id) on delete restrict,
  payment_reference text,
  created_at timestamptz not null default now(),
  unique(period,person_id,kind),
  check((paid_at is null and paid_by is null) or (paid_at is not null and paid_by is not null))
);
create index if not exists finance_obligations_paid_idx on public.finance_monthly_obligations(paid_at);
create table if not exists public.finance_monthly_closings (
  period date primary key check(extract(day from period)=1),
  gross_sales numeric(14,2) not null,
  external_income numeric(14,2) not null,
  operating_expenses numeric(14,2) not null,
  salary_due numeric(14,2) not null,
  corrector_due numeric(14,2) not null,
  result_amount numeric(14,2) not null,
  distributed numeric(14,2) not null,
  retained numeric(14,2) not null,
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now()
);
do $$ declare t text;
begin
  foreach t in array array['finance_access_attempts','finance_access_sessions','finance_settings','finance_people','finance_cash_entries','finance_payroll_runs','finance_monthly_obligations','finance_monthly_closings'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from public,anon,authenticated',t);
    execute format('grant select,insert,update,delete on public.%I to service_role',t);
  end loop;
end; $$;

-- Rate limit shared across instances. Count attempts atomically, not in browser memory.
create or replace function public.finance_take_pin_attempt(actor uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare accepted integer;
begin
  if not exists(select 1 from public.profiles p where p.id=actor and p.role='admin'::public.app_role) then return false; end if;
  insert into public.finance_access_attempts(profile_id,window_started_at,attempts)
    values(actor,now(),1)
    on conflict(profile_id) do update set
      window_started_at=case when public.finance_access_attempts.window_started_at<=now()-interval '15 minutes' then now() else public.finance_access_attempts.window_started_at end,
      attempts=case when public.finance_access_attempts.window_started_at<=now()-interval '15 minutes' then 1 else public.finance_access_attempts.attempts+1 end
    where public.finance_access_attempts.window_started_at<=now()-interval '15 minutes' or public.finance_access_attempts.attempts<5
    returning attempts into accepted;
  return accepted is not null;
end; $$;
revoke all on function public.finance_take_pin_attempt(uuid) from public,anon,authenticated;
grant execute on function public.finance_take_pin_attempt(uuid) to service_role;

create or replace function public.finance_save_person(person_id uuid, person_name text, salary numeric, share numeric, active boolean)
returns uuid language plpgsql security definer set search_path='' as $$
declare result uuid; other_share numeric;
begin
  perform pg_advisory_xact_lock(204901::bigint);
  if person_name is null or length(btrim(person_name)) not between 2 and 120 or salary is null or salary<0 or share is null or share<0 or share>100 then raise exception 'Valores inválidos.'; end if;
  select coalesce(sum(p.profit_percent),0) into other_share from public.finance_people p where p.is_active and (person_id is null or p.id<>person_id);
  if active and other_share+share>100 then raise exception 'Percentuais ultrapassam cem por cento.'; end if;
  if person_id is null then
    insert into public.finance_people(display_name,monthly_salary,profit_percent,is_active) values(btrim(person_name),salary,share,active) returning id into result;
  else
    update public.finance_people set display_name=btrim(person_name),monthly_salary=salary,profit_percent=share,is_active=active,updated_at=now() where id=person_id returning id into result;
    if result is null then raise exception 'Pessoa não encontrada.'; end if;
  end if;
  return result;
end; $$;
revoke all on function public.finance_save_person(uuid,text,numeric,numeric,boolean) from public,anon,authenticated;
grant execute on function public.finance_save_person(uuid,text,numeric,numeric,boolean) to service_role;

create or replace function public.finance_generate_payroll(target_period date, actor uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  perform pg_advisory_xact_lock(204902::bigint);
  if target_period is null or extract(day from target_period)<>1 or target_period>date_trunc('month',now() at time zone 'America/Recife')::date then raise exception 'Competência inválida.'; end if;
  if exists(select 1 from public.finance_monthly_closings c where c.period=target_period) then raise exception 'Mês fechado.'; end if;
  insert into public.finance_payroll_runs(period,created_by) values(target_period,actor) on conflict(period) do nothing;
  -- Existing payroll rows stay unchanged, even if a default amount is later edited.
  insert into public.finance_monthly_obligations(period,person_id,name_snapshot,kind,amount)
  select target_period,p.id,p.display_name,'salary',p.monthly_salary from public.finance_people p where p.is_active and p.monthly_salary>0
  on conflict(period,person_id,kind) do nothing;
end; $$;
revoke all on function public.finance_generate_payroll(date,uuid) from public,anon,authenticated;
grant execute on function public.finance_generate_payroll(date,uuid) to service_role;

create or replace function public.finance_period_totals(target_period date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare finish date; start_ts timestamptz; end_ts timestamptz; sales numeric; income numeric; expenses numeric; wages numeric; wages_paid numeric; corrector_due numeric; corrector_paid numeric; payouts numeric; cash_paid numeric;
begin
  if target_period is null or extract(day from target_period)<>1 then raise exception 'Competência inválida.'; end if;
  finish:=(target_period+interval '1 month')::date;
  start_ts:=target_period::timestamp at time zone 'America/Recife'; end_ts:=finish::timestamp at time zone 'America/Recife';
  select coalesce(sum(amount),0) into sales from public.billing_payments where status::text='paid' and paid_at>=start_ts and paid_at<end_ts;
  select coalesce(sum(amount) filter(where direction='income'),0),coalesce(sum(amount) filter(where direction='expense'),0)
    into income,expenses from public.finance_cash_entries where voided_at is null and entry_date>=target_period and entry_date<finish;
  select coalesce(sum(amount) filter(where kind='salary'),0),coalesce(sum(amount) filter(where kind='salary' and paid_at is not null),0),coalesce(sum(amount) filter(where kind='profit_share'),0)
    into wages,wages_paid,payouts from public.finance_monthly_obligations where period=target_period;
  select coalesce(sum(amount_snapshot),0) into corrector_due from public.corrector_earnings where earned_at>=start_ts and earned_at<end_ts;
  select coalesce(sum(amount_snapshot),0) into corrector_paid from public.corrector_earnings where paid_at>=start_ts and paid_at<end_ts;
  select coalesce(sum(amount),0) into cash_paid from public.finance_monthly_obligations where paid_at>=start_ts and paid_at<end_ts;
  return jsonb_build_object('sales',sales,'income',income,'expenses',expenses,'wages',wages,'wages_paid',wages_paid,'corrector_due',corrector_due,'corrector_paid',corrector_paid,'payouts',payouts,'cash_paid',cash_paid,'result',sales+income-expenses-wages-corrector_due,'cash_change',sales+income-expenses-corrector_paid-cash_paid);
end; $$;
revoke all on function public.finance_period_totals(date) from public,anon,authenticated;
grant execute on function public.finance_period_totals(date) to service_role;

create or replace function public.finance_cash_balance()
returns numeric language plpgsql stable security definer set search_path='' as $$
declare cfg public.finance_settings%rowtype; start_ts timestamptz; sales numeric; movement numeric; corrector_paid numeric; paid numeric;
begin
  select * into cfg from public.finance_settings where singleton;
  if not found then return null; end if;
  start_ts:=cfg.opening_date::timestamp at time zone 'America/Recife';
  select coalesce(sum(amount),0) into sales from public.billing_payments where status::text='paid' and paid_at>=start_ts and paid_at<=now();
  select coalesce(sum(case when direction='income' then amount else -amount end),0) into movement from public.finance_cash_entries where voided_at is null and entry_date>=cfg.opening_date and entry_date<=(now() at time zone 'America/Recife')::date;
  select coalesce(sum(amount_snapshot),0) into corrector_paid from public.corrector_earnings where paid_at>=start_ts and paid_at<=now();
  select coalesce(sum(amount),0) into paid from public.finance_monthly_obligations where paid_at>=start_ts and paid_at<=now();
  return cfg.opening_balance+sales+movement-corrector_paid-paid;
end; $$;
revoke all on function public.finance_cash_balance() from public,anon,authenticated;
grant execute on function public.finance_cash_balance() to service_role;

create or replace function public.finance_close_month(target_period date, actor uuid)
returns void language plpgsql security definer set search_path='' as $$
declare totals jsonb; result_amount numeric; distributions numeric; distributable numeric; 
begin
  perform pg_advisory_xact_lock(204902::bigint);
  perform pg_advisory_xact_lock(204901::bigint);
  if target_period is null or extract(day from target_period)<>1 or target_period>=date_trunc('month',now() at time zone 'America/Recife')::date then raise exception 'Feche somente meses encerrados.'; end if;
  if exists(select 1 from public.finance_monthly_closings c where c.period=target_period) then raise exception 'Mês já fechado.'; end if;
  if not exists(select 1 from public.finance_payroll_runs r where r.period=target_period) then raise exception 'Gere a folha antes de fechar.'; end if;
  totals:=public.finance_period_totals(target_period);
  result_amount:=(totals->>'result')::numeric;
  distributable:=greatest(result_amount,0);
  -- Round down each payout to cents; a rounding remainder stays with the company.
  insert into public.finance_monthly_obligations(period,person_id,name_snapshot,kind,amount,percent_snapshot)
    select target_period,p.id,p.display_name,'profit_share',trunc(distributable*p.profit_percent/100,2),p.profit_percent from public.finance_people p
    where p.is_active and p.profit_percent>0 and trunc(distributable*p.profit_percent/100,2)>0;
  select coalesce(sum(amount),0) into distributions from public.finance_monthly_obligations where period=target_period and kind='profit_share';
  insert into public.finance_monthly_closings(period,gross_sales,external_income,operating_expenses,salary_due,corrector_due,result_amount,distributed,retained,created_by)
    values(target_period,(totals->>'sales')::numeric,(totals->>'income')::numeric,(totals->>'expenses')::numeric,(totals->>'wages')::numeric,(totals->>'corrector_due')::numeric,result_amount,distributions,result_amount-distributions,actor);
end; $$;
revoke all on function public.finance_close_month(date,uuid) from public,anon,authenticated;
grant execute on function public.finance_close_month(date,uuid) to service_role;

-- Cash entry changes serialize with month closing (no destructive edits to closed periods).
create or replace function public.finance_add_cash_entry(entry_day date, entry_direction text, entry_description text, entry_amount numeric, actor uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare result uuid;
begin
  perform pg_advisory_xact_lock(204902::bigint);
  if entry_day is null or entry_day>(now() at time zone 'America/Recife')::date or exists(select 1 from public.finance_monthly_closings c where c.period=date_trunc('month',entry_day)::date) then raise exception 'Data inválida ou mês fechado.'; end if;
  insert into public.finance_cash_entries(direction,entry_date,description,amount,created_by)
    values(entry_direction,entry_day,btrim(entry_description),entry_amount,actor) returning id into result;
  return result;
end; $$;
revoke all on function public.finance_add_cash_entry(date,text,text,numeric,uuid) from public,anon,authenticated;
grant execute on function public.finance_add_cash_entry(date,text,text,numeric,uuid) to service_role;

create or replace function public.finance_void_cash_entry(entry_id uuid, actor uuid)
returns void language plpgsql security definer set search_path='' as $$
declare changed uuid;
begin
  perform pg_advisory_xact_lock(204902::bigint);
  update public.finance_cash_entries e set voided_at=now(),voided_by=actor
    where e.id=entry_id and e.voided_at is null and not exists(select 1 from public.finance_monthly_closings c where c.period=date_trunc('month',e.entry_date)::date) returning e.id into changed;
  if changed is null then raise exception 'Lançamento indisponível ou mês fechado.'; end if;
end; $$;
revoke all on function public.finance_void_cash_entry(uuid,uuid) from public,anon,authenticated;
grant execute on function public.finance_void_cash_entry(uuid,uuid) to service_role;
create or replace function public.finance_update_salary(obligation_id uuid, new_amount numeric)
returns void language plpgsql security definer set search_path='' as $$
declare changed uuid;
begin
  perform pg_advisory_xact_lock(204902::bigint);
  update public.finance_monthly_obligations o set amount=new_amount
    where o.id=obligation_id and o.kind='salary' and o.paid_at is null
      and not exists(select 1 from public.finance_monthly_closings c where c.period=o.period) returning o.id into changed;
  if changed is null then raise exception 'Remuneração indisponível, paga ou mês fechado.'; end if;
end; $$;
revoke all on function public.finance_update_salary(uuid,numeric) from public,anon,authenticated;
grant execute on function public.finance_update_salary(uuid,numeric) to service_role;
create or replace function public.finance_corrector_summary(target_period date)
returns table(corrector_id uuid,display_name text,total numeric,paid numeric,pending numeric,corrections bigint)
language sql stable security definer set search_path='' as $$
  select e.corrector_id,coalesce(nullif(btrim(p.full_name),''),'Corretor'),coalesce(sum(e.amount_snapshot),0),
    coalesce(sum(e.amount_snapshot) filter(where e.paid_at is not null),0),
    coalesce(sum(e.amount_snapshot) filter(where e.paid_at is null),0),count(*)
  from public.corrector_earnings e left join public.profiles p on p.id=e.corrector_id
  where e.earned_at>=(target_period::timestamp at time zone 'America/Recife')
    and e.earned_at<(((target_period+interval '1 month')::date)::timestamp at time zone 'America/Recife')
  group by e.corrector_id,p.full_name order by coalesce(sum(e.amount_snapshot),0) desc;
$$;
revoke all on function public.finance_corrector_summary(date) from public,anon,authenticated;
grant execute on function public.finance_corrector_summary(date) to service_role;
commit;
