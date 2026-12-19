begin;
alter table public.billing_products add column if not exists private_lesson_credits integer not null default 0 check(private_lesson_credits>=0), add column if not exists interactive_monitoring_credits integer not null default 0 check(interactive_monitoring_credits>=0);
alter table public.billing_payments add column if not exists private_lesson_credits_snapshot integer not null default 0 check(private_lesson_credits_snapshot>=0), add column if not exists interactive_monitoring_credits_snapshot integer not null default 0 check(interactive_monitoring_credits_snapshot>=0);
alter table public.billing_products drop constraint if exists billing_products_target_and_terms_check;
alter table public.billing_products add constraint billing_products_target_and_terms_check check (
(product_type='essay_subscription' and course_id is null and bundle_id is null and essay_credits>0 and monitoring_credits=0 and mentorship_credits=0 and accompaniment_credits=0 and private_lesson_credits=0 and interactive_monitoring_credits=0 and interval_unit is not null)
or (product_type='essay_credit_pack' and course_id is null and bundle_id is null and essay_credits>=0 and monitoring_credits>=0 and mentorship_credits>=0 and accompaniment_credits>=0 and private_lesson_credits>=0 and interactive_monitoring_credits>=0 and essay_credits+monitoring_credits+mentorship_credits+accompaniment_credits+private_lesson_credits+interactive_monitoring_credits>0 and interval_unit is null)
or (product_type='mentorship_credit_pack' and course_id is null and bundle_id is null and essay_credits=0 and monitoring_credits=0 and mentorship_credits>0 and accompaniment_credits=0 and private_lesson_credits=0 and interactive_monitoring_credits=0 and interval_unit is null)
or (product_type='course_subscription' and course_id is not null and bundle_id is null and essay_credits>=0 and monitoring_credits>=0 and mentorship_credits>=0 and accompaniment_credits>=0 and private_lesson_credits>=0 and interactive_monitoring_credits>=0 and interval_unit is not null)
or (product_type='course_bundle' and course_id is null and bundle_id is not null and essay_credits=0 and monitoring_credits=0 and mentorship_credits=0 and accompaniment_credits=0 and private_lesson_credits=0 and interactive_monitoring_credits=0 and interval_unit is not null));
create table if not exists public.private_lesson_wallet_transactions(id uuid primary key default gen_random_uuid(),student_id uuid not null references public.profiles(id),amount_delta integer not null check(amount_delta<>0),transaction_type text not null check(transaction_type in('purchase','debit','refund','adjustment','expiration')),description text not null,payment_id uuid references public.billing_payments(id),idempotency_key text unique,created_by uuid references public.profiles(id),created_at timestamptz not null default now());
create table if not exists public.interactive_monitoring_wallet_transactions(id uuid primary key default gen_random_uuid(),student_id uuid not null references public.profiles(id),amount_delta integer not null check(amount_delta<>0),transaction_type text not null check(transaction_type in('purchase','debit','refund','adjustment','expiration')),description text not null,payment_id uuid references public.billing_payments(id),idempotency_key text unique,created_by uuid references public.profiles(id),created_at timestamptz not null default now());
create index if not exists private_lesson_wallet_student_idx on public.private_lesson_wallet_transactions(student_id,created_at desc);
create index if not exists interactive_monitoring_wallet_student_idx on public.interactive_monitoring_wallet_transactions(student_id,created_at desc);
alter table public.private_lesson_wallet_transactions enable row level security;
alter table public.interactive_monitoring_wallet_transactions enable row level security;
drop policy if exists private_lesson_wallet_read on public.private_lesson_wallet_transactions;
create policy private_lesson_wallet_read on public.private_lesson_wallet_transactions for select to authenticated using(student_id=(select auth.uid()) or public.is_admin());
drop policy if exists interactive_monitoring_wallet_read on public.interactive_monitoring_wallet_transactions;
create policy interactive_monitoring_wallet_read on public.interactive_monitoring_wallet_transactions for select to authenticated using(student_id=(select auth.uid()) or public.is_admin());
grant select on public.private_lesson_wallet_transactions,public.interactive_monitoring_wallet_transactions to authenticated;
create or replace function public.snapshot_billing_payment_product() returns trigger language plpgsql security definer set search_path='' as $$
declare p public.billing_products%rowtype;
begin
select * into p from public.billing_products where id=new.product_id and is_active;
if not found then raise exception 'Produto não encontrado ou indisponível.'; end if;
if new.subscription_id is not null and not exists(select 1 from public.billing_subscriptions where id=new.subscription_id and student_id=new.student_id and product_id=new.product_id) then raise exception 'Assinatura incompatível.'; end if;
new.amount:=p.price; new.currency:=p.currency; new.product_title_snapshot:=p.title; new.product_type_snapshot:=p.product_type;
new.essay_credits_snapshot:=p.essay_credits; new.monitoring_credits_snapshot:=p.monitoring_credits; new.mentorship_credits_snapshot:=p.mentorship_credits; new.accompaniment_credits_snapshot:=p.accompaniment_credits;
new.private_lesson_credits_snapshot:=p.private_lesson_credits; new.interactive_monitoring_credits_snapshot:=p.interactive_monitoring_credits;
return new; end $$;
create or replace function public.grant_new_credit_wallets_paid() returns trigger language plpgsql security definer set search_path='' as $$
begin
if new.status='paid'::public.billing_payment_status and old.status is distinct from new.status then
if new.private_lesson_credits_snapshot>0 then insert into public.private_lesson_wallet_transactions(student_id,amount_delta,transaction_type,description,payment_id,idempotency_key) values(new.student_id,new.private_lesson_credits_snapshot,'purchase','Créditos de aula particular: '||new.product_title_snapshot,new.id,'payment-private-lesson:'||new.id::text) on conflict(idempotency_key) do nothing; end if;
if new.interactive_monitoring_credits_snapshot>0 then insert into public.interactive_monitoring_wallet_transactions(student_id,amount_delta,transaction_type,description,payment_id,idempotency_key) values(new.student_id,new.interactive_monitoring_credits_snapshot,'purchase','Créditos de monitoria interativa: '||new.product_title_snapshot,new.id,'payment-interactive-monitoring:'||new.id::text) on conflict(idempotency_key) do nothing; end if;
end if; return new; end $$;
drop trigger if exists billing_payment_new_credit_wallets on public.billing_payments;
create trigger billing_payment_new_credit_wallets after update of status on public.billing_payments for each row execute function public.grant_new_credit_wallets_paid();
commit;