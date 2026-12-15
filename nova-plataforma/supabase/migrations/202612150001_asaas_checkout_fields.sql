begin;

alter table public.billing_payments
  add column if not exists asaas_checkout_id text,
  add column if not exists asaas_checkout_url text,
  add column if not exists payment_mode text
    check (payment_mode is null or payment_mode in ('detached','installment','recurring'));

alter table public.billing_subscriptions
  add column if not exists payment_mode text
    check (payment_mode is null or payment_mode in ('installment','recurring'));

create unique index if not exists billing_payments_asaas_checkout_id_idx
  on public.billing_payments(asaas_checkout_id)
  where asaas_checkout_id is not null;

create index if not exists billing_payments_asaas_pending_checkout_idx
  on public.billing_payments(provider, status, created_at desc)
  where provider = 'asaas';

commit;
