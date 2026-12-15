-- Cupom no checkout de cartão, com desconto persistente nas renovações.
begin;

alter table public.billing_subscriptions
  add column if not exists coupon_id uuid references public.discount_coupons(id) on delete set null,
  add column if not exists coupon_code_snapshot text,
  add column if not exists discount_percent_snapshot integer not null default 0
    check (discount_percent_snapshot between 0 and 99),
  add column if not exists discount_amount_snapshot numeric(10,2) not null default 0
    check (discount_amount_snapshot >= 0);

-- O preço local da assinatura também representa o valor com desconto recorrente.
create or replace function public.snapshot_billing_subscription_product()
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
  if not found then raise exception 'Produto de assinatura não encontrado.'; end if;
  if selected_product.product_type not in (
    'essay_subscription'::public.billing_product_kind,
    'course_subscription'::public.billing_product_kind,
    'course_bundle'::public.billing_product_kind
  ) then
    raise exception 'O produto selecionado não é uma assinatura.';
  end if;
  if coalesce(new.discount_percent_snapshot, 0) not between 0 and 99 then
    raise exception 'O desconto da assinatura deve ser entre 0 e 99 por cento.';
  end if;

  new.product_title_snapshot := selected_product.title;
  new.product_type_snapshot := selected_product.product_type;
  new.price_snapshot := selected_product.price -
    round(selected_product.price * coalesce(new.discount_percent_snapshot, 0) / 100.0, 2);
  new.currency_snapshot := selected_product.currency;
  new.essay_credits_snapshot := selected_product.essay_credits;
  new.interval_unit_snapshot := selected_product.interval_unit;
  new.interval_count_snapshot := selected_product.interval_count;
  new.discount_amount_snapshot := round(
    selected_product.price * coalesce(new.discount_percent_snapshot, 0) / 100.0, 2
  );
  return new;
end;
$$;

-- Reserva o cupom e cria assinatura/pedido numa única transação.
create or replace function public.create_asaas_card_checkout_order(
  target_product_id uuid,
  target_payment_mode text,
  target_coupon_code text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  selected_product public.billing_products%rowtype;
  selected_coupon public.discount_coupons%rowtype;
  normalized_code text := upper(nullif(btrim(target_coupon_code), ''));
  selected_discount integer := 0;
  selected_discount_amount numeric(10,2) := 0;
  final_amount numeric(10,2);
  used_count bigint;
  created_subscription_id uuid;
  created_payment_id uuid;
begin
  if current_user_id is null then
    raise exception 'Entre na sua conta para continuar.';
  end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = current_user_id
      and p.role in ('account'::public.app_role, 'student'::public.app_role)
  ) then
    raise exception 'Esta conta não está autorizada a realizar compras.';
  end if;
  if target_payment_mode not in ('detached', 'installment', 'recurring') then
    raise exception 'Modalidade de pagamento inválida.';
  end if;

  select * into selected_product
  from public.billing_products p
  where p.id = target_product_id and p.is_active = true
  for share;
  if not found then raise exception 'Plano não encontrado ou indisponível.'; end if;

  if target_payment_mode = 'recurring' and selected_product.interval_unit is null then
    raise exception 'Este produto não permite cobrança recorrente.';
  end if;
  if target_payment_mode = 'detached' and selected_product.interval_unit is not null then
    raise exception 'Selecione uma modalidade válida para este plano.';
  end if;
  if target_payment_mode = 'installment' and selected_product.interval_unit is distinct from 'year'::public.billing_interval then
    raise exception 'O parcelamento está disponível somente para planos anuais.';
  end if;

  if normalized_code is not null then
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended(normalized_code, 441)
    );
    select * into selected_coupon
    from public.discount_coupons c
    where c.code = normalized_code and c.is_active = true
    for update;
    if not found then raise exception 'Cupom inválido ou inativo.'; end if;
    if selected_coupon.starts_at is not null and selected_coupon.starts_at > now() then
      raise exception 'Este cupom ainda não está disponível.';
    end if;
    if selected_coupon.expires_at is not null and selected_coupon.expires_at <= now() then
      raise exception 'Este cupom expirou.';
    end if;
    if exists (
      select 1 from public.discount_coupon_redemptions r
      where r.coupon_id = selected_coupon.id
        and r.student_id = current_user_id
        and r.status in ('pending','paid')
    ) then
      raise exception 'Você já utilizou ou possui uma solicitação pendente deste cupom.';
    end if;
    select count(*) into used_count
    from public.discount_coupon_redemptions r
    where r.coupon_id = selected_coupon.id and r.status in ('pending','paid');
    if selected_coupon.max_redemptions is not null
       and used_count >= selected_coupon.max_redemptions then
      raise exception 'Este cupom atingiu o limite de utilizações.';
    end if;
    selected_discount := selected_coupon.discount_percent;
  end if;

  -- Bolsa integral: concede os benefícios sem criar uma cobrança de cartão.
  if selected_discount = 100 then
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended(current_user_id::text, 8702)
    );
    insert into public.discount_coupon_redemptions (
      coupon_id, student_id, product_id, code_snapshot, discount_percent,
      original_amount, discount_amount, final_amount, status
    ) values (
      selected_coupon.id, current_user_id, selected_product.id,
      selected_coupon.code, selected_discount, selected_product.price,
      selected_product.price, 0, 'paid'
    );

    update public.profiles
    set role = 'student'::public.app_role
    where id = current_user_id
      and role = 'account'::public.app_role;

    if selected_product.essay_credits > 0 then
      insert into public.essay_credit_transactions (
        student_id, transaction_type, amount_delta, description, idempotency_key
      ) values (
        current_user_id, 'purchase'::public.credit_transaction_kind,
        selected_product.essay_credits,
        'Bolsa integral (' || selected_coupon.code || '): ' || selected_product.title,
        'coupon-card-free-essay:' || selected_coupon.id::text || ':' || current_user_id::text
      ) on conflict (idempotency_key) do nothing;
    end if;
    if selected_product.monitoring_credits > 0 then
      insert into public.monitoring_wallet_transactions (
        student_id, transaction_type, amount_delta, description, idempotency_key
      ) values (
        current_user_id, 'purchase', selected_product.monitoring_credits,
        'Bolsa integral (' || selected_coupon.code || '): ' || selected_product.title,
        'coupon-card-free-monitoring:' || selected_coupon.id::text || ':' || current_user_id::text
      ) on conflict (idempotency_key) do nothing;
    end if;
    if selected_product.mentorship_credits > 0 then
      insert into public.mentorship_credit_transactions (
        student_id, transaction_type, amount_delta, description, idempotency_key
      ) values (
        current_user_id, 'purchase', selected_product.mentorship_credits,
        'Bolsa integral (' || selected_coupon.code || '): ' || selected_product.title,
        'coupon-card-free-mentorship:' || selected_coupon.id::text || ':' || current_user_id::text
      ) on conflict (idempotency_key) do nothing;
    end if;

    return jsonb_build_object(
      'scholarship', true,
      'payment_id', null,
      'subscription_id', null,
      'amount', 0,
      'original_amount', selected_product.price,
      'discount_percent', 100,
      'discount_amount', selected_product.price,
      'coupon_code', selected_coupon.code
    );
  end if;

  selected_discount_amount := round(
    selected_product.price * selected_discount / 100.0, 2
  );
  final_amount := selected_product.price - selected_discount_amount;
  if final_amount <= 0 then
    raise exception 'O valor final precisa ser maior que zero.';
  end if;

  if target_payment_mode = 'recurring' then
    insert into public.billing_subscriptions (
      student_id, product_id, provider, status, payment_mode,
      coupon_id, coupon_code_snapshot, discount_percent_snapshot,
      discount_amount_snapshot
    ) values (
      current_user_id, selected_product.id, 'asaas',
      'pending'::public.billing_subscription_status, 'recurring',
      selected_coupon.id, selected_coupon.code, selected_discount,
      selected_discount_amount
    ) returning id into created_subscription_id;
  end if;

  insert into public.billing_payments (
    student_id, product_id, subscription_id, provider, status,
    amount, currency, product_title_snapshot, product_type_snapshot,
    essay_credits_snapshot, payment_mode, coupon_id, coupon_code_snapshot,
    discount_percent_snapshot, discount_amount_snapshot
  ) values (
    current_user_id, selected_product.id, created_subscription_id,
    'asaas', 'pending'::public.billing_payment_status,
    final_amount, selected_product.currency, selected_product.title,
    selected_product.product_type, selected_product.essay_credits,
    target_payment_mode, selected_coupon.id, selected_coupon.code,
    selected_discount, selected_discount_amount
  ) returning id into created_payment_id;

  if normalized_code is not null then
    insert into public.discount_coupon_redemptions (
      coupon_id, student_id, product_id, payment_id, code_snapshot,
      discount_percent, original_amount, discount_amount, final_amount, status
    ) values (
      selected_coupon.id, current_user_id, selected_product.id,
      created_payment_id, selected_coupon.code, selected_discount,
      selected_product.price, selected_discount_amount, final_amount, 'pending'
    );
  end if;

  return jsonb_build_object(
    'payment_id', created_payment_id,
    'subscription_id', created_subscription_id,
    'amount', final_amount,
    'original_amount', selected_product.price,
    'discount_percent', selected_discount,
    'discount_amount', selected_discount_amount,
    'coupon_code', selected_coupon.code
  );
end;
$$;

revoke all on function public.create_asaas_card_checkout_order(uuid, text, text)
  from public, anon;
grant execute on function public.create_asaas_card_checkout_order(uuid, text, text)
  to authenticated;

commit;
