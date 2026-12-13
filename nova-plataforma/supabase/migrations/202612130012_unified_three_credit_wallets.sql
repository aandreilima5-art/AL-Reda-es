-- Independent correction, monitoria and mentorship wallets in one commercial plan.
begin;

alter table public.billing_products
  add column if not exists monitoring_credits integer not null default 0
  check (monitoring_credits >= 0);

alter table public.billing_payments
  add column if not exists monitoring_credits_snapshot integer not null default 0
  check (monitoring_credits_snapshot >= 0);

alter table public.billing_products
  drop constraint if exists billing_products_target_and_terms_check;
alter table public.billing_products
  add constraint billing_products_target_and_terms_check check (
    (product_type = 'essay_subscription'
      and course_id is null and bundle_id is null
      and essay_credits > 0 and monitoring_credits = 0 and mentorship_credits = 0
      and interval_unit is not null)
    or
    (product_type = 'essay_credit_pack'
      and course_id is null and bundle_id is null
      and essay_credits >= 0 and monitoring_credits >= 0 and mentorship_credits >= 0
      and essay_credits + monitoring_credits + mentorship_credits > 0
      and interval_unit is null)
    or
    (product_type = 'mentorship_credit_pack'
      and course_id is null and bundle_id is null
      and essay_credits = 0 and monitoring_credits = 0 and mentorship_credits > 0
      and interval_unit is null)
    or
    (product_type = 'course_subscription'
      and course_id is not null and bundle_id is null
      and essay_credits = 0 and monitoring_credits = 0 and mentorship_credits = 0
      and interval_unit is not null)
    or
    (product_type = 'course_bundle'
      and course_id is null and bundle_id is not null
      and essay_credits = 0 and monitoring_credits = 0 and mentorship_credits = 0
      and interval_unit is not null)
  );

alter table public.monitoring_credit_transactions
  drop constraint if exists monitoring_credit_transactions_transaction_type_check;
alter table public.monitoring_credit_transactions
  add constraint monitoring_credit_transactions_transaction_type_check
  check (transaction_type in ('adjustment','booking','refund','expiration','purchase'));

create or replace function public.snapshot_billing_payment_product()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare selected_product public.billing_products%rowtype;
begin
  select * into selected_product
  from public.billing_products p
  where p.id = new.product_id and p.is_active = true;
  if not found then raise exception 'Produto não encontrado ou indisponível.'; end if;

  if new.subscription_id is not null and not exists (
    select 1 from public.billing_subscriptions s
    where s.id = new.subscription_id
      and s.student_id = new.student_id
      and s.product_id = new.product_id
  ) then raise exception 'A assinatura não corresponde ao aluno e ao produto.'; end if;

  new.amount := selected_product.price;
  new.currency := selected_product.currency;
  new.product_title_snapshot := selected_product.title;
  new.product_type_snapshot := selected_product.product_type;
  new.essay_credits_snapshot := selected_product.essay_credits;
  new.monitoring_credits_snapshot := selected_product.monitoring_credits;
  new.mentorship_credits_snapshot := selected_product.mentorship_credits;
  return new;
end;
$$;

create or replace function public.confirm_billing_payment(
  target_payment_id uuid,
  confirmed_provider_payment_id text default null,
  confirmation_time timestamptz default now()
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  selected_payment public.billing_payments%rowtype;
  created_transaction_id uuid;
  payment_ledger_type public.credit_transaction_kind;
begin
  if coalesce((select auth.role()), '') <> 'service_role'
     and not public.is_admin() then
    raise exception 'Apenas o servidor ou um administrador pode confirmar pagamentos.';
  end if;

  select * into selected_payment
  from public.billing_payments p
  where p.id = target_payment_id
  for update;
  if not found then raise exception 'Pagamento não encontrado.'; end if;

  if selected_payment.status = 'paid'::public.billing_payment_status then
    if selected_payment.essay_credits_snapshot > 0 then
      select t.id into created_transaction_id
      from public.essay_credit_transactions t
      where t.payment_id = selected_payment.id
        and t.transaction_type in ('purchase'::public.credit_transaction_kind,'subscription_cycle'::public.credit_transaction_kind);
    elsif selected_payment.mentorship_credits_snapshot > 0 then
      select t.id into created_transaction_id
      from public.mentorship_credit_transactions t
      where t.payment_id = selected_payment.id and t.transaction_type = 'purchase';
    end if;
    return created_transaction_id;
  end if;
  if selected_payment.status <> 'pending'::public.billing_payment_status then
    raise exception 'Somente pagamentos pendentes podem ser confirmados.';
  end if;

  update public.billing_payments
  set status = 'paid'::public.billing_payment_status,
      provider_payment_id = coalesce(confirmed_provider_payment_id, provider_payment_id),
      paid_at = coalesce(confirmation_time, now())
  where id = selected_payment.id;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(selected_payment.student_id::text, 8702)
  );

  if selected_payment.essay_credits_snapshot > 0 then
    payment_ledger_type := case
      when selected_payment.product_type_snapshot = 'essay_subscription'::public.billing_product_kind
      then 'subscription_cycle'::public.credit_transaction_kind
      else 'purchase'::public.credit_transaction_kind
    end;
    insert into public.essay_credit_transactions(
      student_id, transaction_type, amount_delta, description,
      payment_id, subscription_id, idempotency_key
    ) values (
      selected_payment.student_id, payment_ledger_type,
      selected_payment.essay_credits_snapshot,
      'Créditos de correção liberados: ' || selected_payment.product_title_snapshot,
      selected_payment.id, selected_payment.subscription_id,
      'payment:' || selected_payment.id::text
    )
    on conflict (idempotency_key) do nothing
    returning id into created_transaction_id;
  end if;

  if selected_payment.monitoring_credits_snapshot > 0 then
    insert into public.monitoring_credit_transactions(
      student_id, transaction_type, amount_delta, description, idempotency_key, created_by
    ) values (
      selected_payment.student_id, 'purchase',
      selected_payment.monitoring_credits_snapshot,
      'Créditos de monitoria liberados: ' || selected_payment.product_title_snapshot,
      'payment-monitoring:' || selected_payment.id::text, (select auth.uid())
    ) on conflict (idempotency_key) do nothing;
  end if;

  if selected_payment.mentorship_credits_snapshot > 0 then
    insert into public.mentorship_credit_transactions(
      student_id, transaction_type, amount_delta, description, payment_id, idempotency_key
    ) values (
      selected_payment.student_id, 'purchase',
      selected_payment.mentorship_credits_snapshot,
      'Créditos de mentoria liberados: ' || selected_payment.product_title_snapshot,
      selected_payment.id, 'payment-mentorship:' || selected_payment.id::text
    ) on conflict (idempotency_key) do nothing;
  end if;

  if selected_payment.subscription_id is not null then
    update public.billing_subscriptions
    set status = 'active'::public.billing_subscription_status
    where id = selected_payment.subscription_id
      and status in ('pending'::public.billing_subscription_status,'past_due'::public.billing_subscription_status);
  end if;
  return created_transaction_id;
end;
$$;

commit;
