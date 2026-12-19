alter table public.billing_products
  add column if not exists is_featured_public boolean not null default false,
  add column if not exists featured_payment_option_code text;

create unique index if not exists billing_products_single_featured_public_idx
  on public.billing_products (is_featured_public)
  where is_featured_public = true;
