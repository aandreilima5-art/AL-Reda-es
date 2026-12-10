-- AM Platform: commercial catalog, subscriptions, payments and essay-credit ledger.
-- Apply after 202612100007_essays_corrections_schema.sql.
-- Payments never create course enrollments; enrollment remains an explicit admin action.
begin;

create type public.billing_product_kind as enum (
  'essay_subscription',
  'essay_credit_pack',
  'course_subscription',
  'course_bundle'
);
create type public.billing_interval as enum ('week', 'month', 'year');
create type public.billing_payment_status as enum (
  'pending', 'paid', 'failed', 'refunded', 'cancelled'
);
create type public.billing_subscription_status as enum (
  'pending', 'active', 'past_due', 'paused', 'cancelled', 'expired'
);
create type public.credit_transaction_kind as enum (
  'purchase', 'subscription_cycle', 'debit', 'refund', 'adjustment', 'expiration'
);

-- Course bundles are catalog groupings only. They do not create enrollments.
create table public.course_bundles (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  is_active boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.course_bundle_items (
  bundle_id uuid not null references public.course_bundles(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete restrict,
  created_at timestamptz not null default now(),
  primary key (bundle_id, course_id)
);

-- One catalog supports essay quotas, one-off credit packs, course subscriptions
-- and bundles. Price and terms are snapshotted again on each payment.
create table public.billing_products (
  id uuid primary key default gen_random_uuid(),
  product_type public.billing_product_kind not null,
  title text not null,
  description text,
  price numeric(10,2) not null check (price > 0),
  currency text not null default 'BRL' check (currency = 'BRL'),
  essay_credits integer not null default 0 check (essay_credits >= 0),
  interval_unit public.billing_interval,
  interval_count integer not null default 1 check (interval_count > 0),
  course_id uuid references public.courses(id) on delete restrict,
  bundle_id uuid references public.course_bundles(id) on delete restrict,
  is_active boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint billing_products_target_and_terms_check check (
    (product_type = 'essay_subscription'
      and course_id is null and bundle_id is null
      and essay_credits > 0 and interval_unit is not null)
    or
    (product_type = 'essay_credit_pack'
      and course_id is null and bundle_id is null
      and essay_credits > 0 and interval_unit is null)
    or
    (product_type = 'course_subscription'
      and course_id is not null and bundle_id is null
      and essay_credits = 0 and interval_unit is not null)
    or
    (product_type = 'course_bundle'
      and course_id is null and bundle_id is not null
      and essay_credits = 0 and interval_unit is not null)
  )
);
create index billing_products_active_idx
  on public.billing_products(product_type, is_active);

create table public.billing_subscriptions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete restrict,
  product_id uuid not null references public.billing_products(id) on delete restrict,
  product_title_snapshot text not null,
  product_type_snapshot public.billing_product_kind not null,
  price_snapshot numeric(10,2) not null check (price_snapshot > 0),
  currency_snapshot text not null default 'BRL' check (currency_snapshot = 'BRL'),
  essay_credits_snapshot integer not null default 0 check (essay_credits_snapshot >= 0),
  interval_unit_snapshot public.billing_interval,
  interval_count_snapshot integer not null default 1 check (interval_count_snapshot > 0),
  provider text not null default 'manual',
  provider_customer_id text,
  provider_subscription_id text,
  status public.billing_subscription_status not null default 'pending',
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    current_period_start is null or current_period_end is null
    or current_period_end > current_period_start
  )
);
create function public.snapshot_billing_subscription_product()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  selected_product public.billing_products%rowtype;
begin
  select * into selected_product
  from public.billing_products p
  where p.id = new.product_id;
  if not found then
    raise exception 'Produto de assinatura não encontrado.';
  end if;
  if selected_product.product_type not in (
    'essay_subscription'::public.billing_product_kind,
    'course_subscription'::public.billing_product_kind,
    'course_bundle'::public.billing_product_kind
  ) then
    raise exception 'O produto selecionado não é uma assinatura.';
  end if;

  new.product_title_snapshot := selected_product.title;
  new.product_type_snapshot := selected_product.product_type;
  new.price_snapshot := selected_product.price;
  new.currency_snapshot := selected_product.currency;
  new.essay_credits_snapshot := selected_product.essay_credits;
  new.interval_unit_snapshot := selected_product.interval_unit;
  new.interval_count_snapshot := selected_product.interval_count;
  return new;
end;
$$;

create trigger billing_subscriptions_snapshot_product
before insert or update of product_id on public.billing_subscriptions
for each row execute function public.snapshot_billing_subscription_product();

create unique index billing_subscriptions_provider_ref_idx
  on public.billing_subscriptions(provider, provider_subscription_id)
  where provider_subscription_id is not null;
create index billing_subscriptions_student_idx
  on public.billing_subscriptions(student_id, status, created_at desc);

create table public.billing_payments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete restrict,
  product_id uuid not null references public.billing_products(id) on delete restrict,
  subscription_id uuid references public.billing_subscriptions(id) on delete set null,
  provider text not null default 'manual',
  provider_payment_id text,
  status public.billing_payment_status not null default 'pending',
  amount numeric(10,2) not null check (amount > 0),
  currency text not null default 'BRL' check (currency = 'BRL'),
  product_title_snapshot text not null,
  product_type_snapshot public.billing_product_kind not null,
  essay_credits_snapshot integer not null default 0 check (essay_credits_snapshot >= 0),
  paid_at timestamptz,
  refunded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index billing_payments_provider_ref_idx
  on public.billing_payments(provider, provider_payment_id)
  where provider_payment_id is not null;
create index billing_payments_student_idx
  on public.billing_payments(student_id, created_at desc);

-- Provider events are deduplicated by (provider, provider_event_id).
-- Store only the payload needed for reconciliation; this table is admin-only.
create table public.billing_payment_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  provider_event_id text not null,
  event_type text not null,
  payment_id uuid references public.billing_payments(id) on delete set null,
  payload jsonb not null default '{}'::jsonb,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  processing_error text,
  unique (provider, provider_event_id)
);

-- Immutable ledger: positive amount_delta adds credits; negative consumes them.
-- A balance is always SUM(amount_delta), never an independently editable counter.
create table public.essay_credit_transactions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete restrict,
  transaction_type public.credit_transaction_kind not null,
  amount_delta integer not null check (amount_delta <> 0),
  description text not null,
  payment_id uuid references public.billing_payments(id) on delete restrict,
  subscription_id uuid references public.billing_subscriptions(id) on delete restrict,
  essay_id uuid references public.essays(id) on delete set null,
  idempotency_key text unique,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  check (
    (transaction_type in ('purchase', 'subscription_cycle', 'refund')
      and amount_delta > 0)
    or (transaction_type in ('debit', 'expiration') and amount_delta < 0)
    or transaction_type = 'adjustment'
  )
);
create index essay_credit_transactions_student_idx
  on public.essay_credit_transactions(student_id, created_at desc);
create unique index essay_credit_payment_type_idx
  on public.essay_credit_transactions(payment_id, transaction_type)
  where payment_id is not null;
create unique index essay_credit_one_debit_per_essay_idx
  on public.essay_credit_transactions(essay_id)
  where essay_id is not null and transaction_type = 'debit';

create trigger course_bundles_set_updated_at
before update on public.course_bundles
for each row execute function public.set_updated_at();
create trigger billing_products_set_updated_at
before update on public.billing_products
for each row execute function public.set_updated_at();
create trigger billing_subscriptions_set_updated_at
before update on public.billing_subscriptions
for each row execute function public.set_updated_at();
create trigger billing_payments_set_updated_at
before update on public.billing_payments
for each row execute function public.set_updated_at();

create function public.reject_essay_credit_transaction_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'O extrato de créditos é imutável.';
end;
$$;

create trigger essay_credit_transactions_immutable
before update or delete on public.essay_credit_transactions
for each row execute function public.reject_essay_credit_transaction_mutation();

-- Admin-only manual credit adjustment. The advisory locks serialize both
-- repeated request keys and balance checks for the same student.
create function public.admin_adjust_essay_credits(
  target_student_id uuid,
  credits_delta integer,
  adjustment_reason text,
  request_key text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$$
declare
  existing_transaction_id uuid;
  current_balance bigint;
  existing_student_id uuid;
  existing_delta integer;
  existing_reason text;
  new_transaction_id uuid;
begin
  if not public.is_admin() then
    raise exception 'Apenas administradores podem ajustar créditos.';
  end if;
  if credits_delta = 0 then
    raise exception 'O ajuste deve ser diferente de zero.';
  end if;
  if nullif(btrim(adjustment_reason), '') is null
     or nullif(btrim(request_key), '') is null then
    raise exception 'Informe o motivo e a chave única do ajuste.';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(request_key, 1)
  );
  select t.id, t.student_id, t.amount_delta, t.description
    into existing_transaction_id, existing_student_id, existing_delta, existing_reason
  from public.essay_credit_transactions t
  where t.idempotency_key = request_key;
  if existing_transaction_id is not null then
    if existing_student_id <> target_student_id
       or existing_delta <> credits_delta
       or existing_reason <> btrim(adjustment_reason) then
      raise exception 'A chave de idempotência já foi usada para outro ajuste.';
    end if;
    return existing_transaction_id;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(target_student_id::text, 2)
  );
  if not exists (
    select 1 from public.profiles p
    where p.id = target_student_id
      and p.role = 'student'::public.app_role
  ) then
    raise exception 'Aluno não encontrado.';
  end if;

  select coalesce(sum(t.amount_delta), 0)
    into current_balance
  from public.essay_credit_transactions t
  where t.student_id = target_student_id;

  if current_balance + credits_delta < 0 then
    raise exception 'O ajuste não pode deixar o saldo de créditos negativo.';
  end if;

  insert into public.essay_credit_transactions (
    student_id, transaction_type, amount_delta, description,
    idempotency_key, created_by
  ) values (
    target_student_id, 'adjustment'::public.credit_transaction_kind,
    credits_delta, btrim(adjustment_reason), request_key, (select auth.uid())
  )
  returning id into new_transaction_id;

  return new_transaction_id;
end;
$$;

-- Enable RLS.
alter table public.course_bundles enable row level security;
alter table public.course_bundle_items enable row level security;
alter table public.billing_products enable row level security;
alter table public.billing_subscriptions enable row level security;
alter table public.billing_payments enable row level security;
alter table public.billing_payment_events enable row level security;
alter table public.essay_credit_transactions enable row level security;

-- Public catalog: only active offers and bundles can be discovered.
create policy "course_bundles_read_active"
on public.course_bundles for select to anon, authenticated
using (is_active or public.is_admin());
create policy "course_bundles_admin_insert"
on public.course_bundles for insert to authenticated
with check (public.is_admin());
create policy "course_bundles_admin_update"
on public.course_bundles for update to authenticated
using (public.is_admin()) with check (public.is_admin());
create policy "course_bundles_admin_delete"
on public.course_bundles for delete to authenticated
using (public.is_admin());

create policy "course_bundle_items_read_active"
on public.course_bundle_items for select to anon, authenticated
using (
  exists (
    select 1 from public.course_bundles b
    where b.id = bundle_id and (b.is_active or public.is_admin())
  )
);
create policy "course_bundle_items_admin_insert"
on public.course_bundle_items for insert to authenticated
with check (public.is_admin());
create policy "course_bundle_items_admin_update"
on public.course_bundle_items for update to authenticated
using (public.is_admin()) with check (public.is_admin());
create policy "course_bundle_items_admin_delete"
on public.course_bundle_items for delete to authenticated
using (public.is_admin());

create policy "billing_products_read_active"
on public.billing_products for select to anon, authenticated
using (is_active or public.is_admin());
create policy "billing_products_admin_insert"
on public.billing_products for insert to authenticated
with check (public.is_admin());
create policy "billing_products_admin_update"
on public.billing_products for update to authenticated
using (public.is_admin()) with check (public.is_admin());
create policy "billing_products_admin_delete"
on public.billing_products for delete to authenticated
using (public.is_admin());

create policy "billing_subscriptions_read_own_or_admin"
on public.billing_subscriptions for select to authenticated
using (student_id = (select auth.uid()) or public.is_admin());
create policy "billing_payments_read_own_or_admin"
on public.billing_payments for select to authenticated
using (student_id = (select auth.uid()) or public.is_admin());
create policy "billing_payment_events_admin_read"
on public.billing_payment_events for select to authenticated
using (public.is_admin());
create policy "essay_credit_transactions_read_own_or_admin"
on public.essay_credit_transactions for select to authenticated
using (student_id = (select auth.uid()) or public.is_admin());

-- No direct client writes to payments, subscriptions, provider events or ledger.
-- Server-side webhook processing uses the secret service role; manual adjustments
-- use the narrowly scoped admin RPC below.
grant select on public.course_bundles, public.course_bundle_items,
  public.billing_products to anon, authenticated;
grant insert, update, delete on public.course_bundles,
  public.course_bundle_items, public.billing_products to authenticated;
grant select on public.billing_subscriptions, public.billing_payments,
  public.billing_payment_events, public.essay_credit_transactions to authenticated;

revoke all on function public.admin_adjust_essay_credits(uuid, integer, text, text)
  from public, anon;
grant execute on function public.admin_adjust_essay_credits(uuid, integer, text, text)
  to authenticated;

commit;
