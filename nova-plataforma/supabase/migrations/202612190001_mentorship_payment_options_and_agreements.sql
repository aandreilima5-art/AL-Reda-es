-- Payment modalities belong to a single mentorship product; they are not duplicate products.
begin;

create table if not exists public.billing_product_payment_options (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.billing_products(id) on delete cascade,
  code text not null check (code in ('monthly_recurring','annual_recurring','annual_installment','annual_upfront')),
  title text not null,
  price numeric(10,2) not null check (price > 0),
  original_price numeric(10,2) not null check (original_price > 0),
  is_on_sale boolean not null default false,
  sale_price numeric(10,2),
  payment_methods text[] not null default array['CREDIT_CARD']::text[],
  commitment_months integer not null check (commitment_months in (1,12)),
  monthly_mentorship_credits integer not null default 0 check (monthly_mentorship_credits >= 0),
  installment_count integer,
  requires_contract boolean not null default false,
  is_active boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint billing_product_payment_options_sale_check check (
    (is_on_sale and sale_price is not null and sale_price > 0 and sale_price < original_price)
    or (not is_on_sale and (sale_price is null or (sale_price > 0 and sale_price < original_price)))
  ),
  constraint billing_product_payment_options_installment_check check (
    (code = 'annual_installment' and installment_count between 2 and 12)
    or (code <> 'annual_installment' and installment_count is null)
  ),
  constraint billing_product_payment_options_commitment_check check (
    (code = 'monthly_recurring' and commitment_months = 1 and requires_contract = false)
    or (code <> 'monthly_recurring' and commitment_months = 12 and requires_contract = true)
  ),
  unique(product_id, code)
);

create index if not exists billing_product_payment_options_catalog_idx
  on public.billing_product_payment_options(product_id, is_active, display_order);

alter table public.billing_product_payment_options enable row level security;
create policy billing_product_payment_options_read_active
  on public.billing_product_payment_options for select to anon, authenticated
  using (is_active or public.is_admin());
create policy billing_product_payment_options_admin_write
  on public.billing_product_payment_options for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
grant select on public.billing_product_payment_options to anon, authenticated;
grant insert, update, delete on public.billing_product_payment_options to authenticated;

create trigger billing_product_payment_options_set_updated_at
before update on public.billing_product_payment_options
for each row execute function public.set_updated_at();

alter table public.billing_payments
  add column if not exists payment_option_id uuid references public.billing_product_payment_options(id) on delete set null,
  add column if not exists payment_option_title_snapshot text,
  add column if not exists mentorship_release_month integer,
  add column if not exists mentorship_monthly_credits_snapshot integer not null default 0,
  add column if not exists payment_option_code_snapshot text;

alter table public.billing_subscriptions
  add column if not exists payment_option_id uuid references public.billing_product_payment_options(id) on delete set null,
  add column if not exists payment_option_title_snapshot text,
  add column if not exists payment_option_code_snapshot text,
  add column if not exists mentorship_monthly_credits_snapshot integer not null default 0,
  add column if not exists commitment_months_snapshot integer;

create table if not exists public.mentorship_agreements (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete restrict,
  product_id uuid not null references public.billing_products(id) on delete restrict,
  payment_option_id uuid not null references public.billing_product_payment_options(id) on delete restrict,
  payment_id uuid references public.billing_payments(id) on delete set null,
  agreement_version text not null,
  agreement_text text not null,
  agreement_sha256 text not null,
  signer_full_name text not null,
  signer_document text,
  signed_at timestamptz not null default now(),
  signature_ip inet,
  user_agent text,
  status text not null default 'signed' check (status in ('signed','active','cancelled','expired')),
  created_at timestamptz not null default now()
);
create index if not exists mentorship_agreements_student_idx
  on public.mentorship_agreements(student_id, signed_at desc);
alter table public.mentorship_agreements enable row level security;
create policy mentorship_agreements_read_own_or_admin
  on public.mentorship_agreements for select to authenticated
  using (student_id = (select auth.uid()) or public.is_admin());
grant select on public.mentorship_agreements to authenticated;

create table if not exists public.mentorship_terms_acceptances (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete restrict,
  product_id uuid not null references public.billing_products(id) on delete restrict,
  payment_option_id uuid not null references public.billing_product_payment_options(id) on delete restrict,
  terms_version text not null,
  terms_text text not null,
  terms_sha256 text not null,
  accepted_at timestamptz not null default now(),
  accepted_ip inet,
  user_agent text,
  created_at timestamptz not null default now()
);
create index if not exists mentorship_terms_acceptances_student_idx
  on public.mentorship_terms_acceptances(student_id, accepted_at desc);
alter table public.mentorship_terms_acceptances enable row level security;
create policy mentorship_terms_acceptances_read_own_or_admin
  on public.mentorship_terms_acceptances for select to authenticated
  using (student_id = (select auth.uid()) or public.is_admin());
grant select on public.mentorship_terms_acceptances to authenticated;

create table if not exists public.mentorship_credit_release_schedule (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete restrict,
  payment_id uuid references public.billing_payments(id) on delete restrict,
  coupon_redemption_id uuid references public.discount_coupon_redemptions(id) on delete restrict,
  payment_option_id uuid not null references public.billing_product_payment_options(id) on delete restrict,
  release_month integer not null check (release_month between 1 and 12),
  credits integer not null check (credits > 0),
  release_at timestamptz not null,
  released_at timestamptz,
  created_at timestamptz not null default now(),
  unique(payment_id, release_month),
  unique(coupon_redemption_id, release_month),
  check ((payment_id is not null and coupon_redemption_id is null) or (payment_id is null and coupon_redemption_id is not null))
);
create index if not exists mentorship_credit_release_due_idx
  on public.mentorship_credit_release_schedule(release_at)
  where released_at is null;
alter table public.mentorship_credit_release_schedule enable row level security;
create policy mentorship_credit_release_read_own_or_admin
  on public.mentorship_credit_release_schedule for select to authenticated
  using (student_id = (select auth.uid()) or public.is_admin());
grant select on public.mentorship_credit_release_schedule to authenticated;

commit;
