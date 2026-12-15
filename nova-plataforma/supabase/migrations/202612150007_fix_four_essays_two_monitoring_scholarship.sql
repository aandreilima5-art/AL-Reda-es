-- Corrige o pacote de 4 correções + 2 monitorias e reconcilia bolsas integrais já resgatadas.
begin;

-- O pacote comercial de quatro correções inclui duas monitorias.
update public.billing_products
set monitoring_credits = 2
where essay_credits = 4
  and monitoring_credits = 0;

-- Recompõe os créditos de monitoria de bolsas integrais já resgatadas.
-- Evita duplicidade considerando as chaves usadas pelos fluxos PIX e cartão.
insert into public.monitoring_wallet_transactions (
  student_id, transaction_type, amount_delta, description, idempotency_key
)
select
  r.student_id,
  'purchase',
  p.monitoring_credits,
  'Bolsa integral (' || r.code_snapshot || '): ' || p.title,
  'coupon-scholarship-monitoring:' || r.id::text
from public.discount_coupon_redemptions r
join public.billing_products p on p.id = r.product_id
where r.status = 'paid'
  and r.discount_percent = 100
  and p.essay_credits = 4
  and p.monitoring_credits = 2
  and not exists (
    select 1
    from public.monitoring_wallet_transactions t
    where t.student_id = r.student_id
      and t.idempotency_key in (
        'coupon-free-monitoring:' || r.id::text,
        'coupon-card-free-monitoring:' || r.coupon_id::text || ':' || r.student_id::text,
        'coupon-scholarship-monitoring:' || r.id::text
      )
  )
on conflict (idempotency_key) do nothing;

commit;
