-- O destaque pertence à modalidade de pagamento dentro de cada plano.
-- Todos os planos permanecem visíveis no catálogo público.
drop index if exists public.billing_products_single_featured_public_idx;
alter table public.billing_products
  drop column if exists is_featured_public,
  add column if not exists featured_payment_option_code text;
