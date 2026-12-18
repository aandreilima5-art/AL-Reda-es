-- O campo price continua sendo o valor efetivamente cobrado.
-- original_price guarda o preço de tabela para exibição quando há promoção.
alter table public.billing_products
  add column if not exists original_price numeric(10,2),
  add column if not exists is_on_sale boolean not null default false;
update public.billing_products set original_price = price where original_price is null;
alter table public.billing_products alter column original_price set not null;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'billing_products_promotion_price_check' and conrelid = 'public.billing_products'::regclass) then
    alter table public.billing_products add constraint billing_products_promotion_price_check
      check (price > 0 and original_price > 0 and (is_on_sale = false or price < original_price));
  end if;
end $$;
