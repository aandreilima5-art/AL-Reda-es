-- Restaura o cálculo de descontos no snapshot de pagamentos e preserva as seis carteiras.
-- A versão anterior da função foi substituída ao adicionar as novas carteiras e deixou
-- de aplicar discount_percent_snapshot ao valor do pagamento.

begin;

create or replace function public.snapshot_billing_payment_product()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  selected_product public.billing_products%rowtype;
  calculated_discount numeric(10,2);
  selected_discount_percent integer;
begin
  select *
    into selected_product
  from public.billing_products p
  where p.id = new.product_id
    and p.is_active = true;

  if not found then
    raise exception 'Produto não encontrado ou indisponível.';
  end if;

  if new.subscription_id is not null and not exists (
    select 1
    from public.billing_subscriptions s
    where s.id = new.subscription_id
      and s.student_id = new.student_id
      and s.product_id = new.product_id
  ) then
    raise exception 'A assinatura não corresponde ao aluno e ao produto.';
  end if;

  selected_discount_percent := coalesce(new.discount_percent_snapshot, 0);
  if selected_discount_percent not between 0 and 99 then
    raise exception 'Percentual de desconto inválido para pagamento.';
  end if;

  calculated_discount := round(
    selected_product.price * selected_discount_percent / 100.0,
    2
  );

  new.discount_amount_snapshot := calculated_discount;
  new.amount := selected_product.price - calculated_discount;
  new.currency := selected_product.currency;
  new.product_title_snapshot := selected_product.title;
  new.product_type_snapshot := selected_product.product_type;

  new.essay_credits_snapshot := selected_product.essay_credits;
  new.monitoring_credits_snapshot := selected_product.monitoring_credits;
  new.mentorship_credits_snapshot := selected_product.mentorship_credits;
  new.accompaniment_credits_snapshot := selected_product.accompaniment_credits;
  new.private_lesson_credits_snapshot := selected_product.private_lesson_credits;
  new.interactive_monitoring_credits_snapshot := selected_product.interactive_monitoring_credits;

  return new;
end;
$$;

revoke all on function public.snapshot_billing_payment_product()
  from public, anon, authenticated;

commit;
