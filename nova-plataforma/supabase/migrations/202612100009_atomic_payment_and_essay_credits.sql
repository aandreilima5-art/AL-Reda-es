-- AM Platform: atomic payment confirmation and essay-credit consumption.
-- Apply after 202612100008_billing_subscriptions_credits.sql.
-- Payment confirmation is server/admin-only. Essay submission consumes one credit atomically.
begin;

-- Snapshot the commercial terms when a payment is created. The client cannot
-- choose its own price, title, product type or credit quantity.
create function public.snapshot_billing_payment_product()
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
  where p.id = new.product_id
    and p.is_active = true;

  if not found then
    raise exception 'Produto não encontrado ou indisponível.';
  end if;

  if new.subscription_id is not null and not exists (
    select 1 from public.billing_subscriptions s
    where s.id = new.subscription_id
      and s.student_id = new.student_id
      and s.product_id = new.product_id
  ) then
    raise exception 'A assinatura não corresponde ao aluno e ao produto.';
  end if;

  new.amount := selected_product.price;
  new.currency := selected_product.currency;
  new.product_title_snapshot := selected_product.title;
  new.product_type_snapshot := selected_product.product_type;
  new.essay_credits_snapshot := selected_product.essay_credits;
  return new;
end;
$$;

create trigger billing_payments_snapshot_product
before insert or update of product_id, subscription_id, student_id
on public.billing_payments
for each row execute function public.snapshot_billing_payment_product();

-- A payment may be confirmed only by an authenticated admin or a trusted
-- server using the Supabase service role. Repeated confirmations are harmless.
create function public.confirm_billing_payment(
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

  if not found then
    raise exception 'Pagamento não encontrado.';
  end if;

  if selected_payment.status = 'paid'::public.billing_payment_status then
    select t.id into created_transaction_id
    from public.essay_credit_transactions t
    where t.payment_id = selected_payment.id
      and t.transaction_type in (
        'purchase'::public.credit_transaction_kind,
        'subscription_cycle'::public.credit_transaction_kind
      );
    return created_transaction_id;
  end if;

  if selected_payment.status <> 'pending'::public.billing_payment_status then
    raise exception 'Somente pagamentos pendentes podem ser confirmados.';
  end if;

  update public.billing_payments
  set status = 'paid'::public.billing_payment_status,
      provider_payment_id = coalesce(
        confirmed_provider_payment_id, provider_payment_id
      ),
      paid_at = coalesce(confirmation_time, now())
  where id = selected_payment.id;

  if selected_payment.essay_credits_snapshot > 0 then
    payment_ledger_type :=
      case
        when selected_payment.product_type_snapshot =
          'essay_subscription'::public.billing_product_kind
          then 'subscription_cycle'::public.credit_transaction_kind
        else 'purchase'::public.credit_transaction_kind
      end;

    insert into public.essay_credit_transactions (
      student_id, transaction_type, amount_delta, description,
      payment_id, subscription_id, idempotency_key
    ) values (
      selected_payment.student_id,
      payment_ledger_type,
      selected_payment.essay_credits_snapshot,
      'Créditos liberados pelo pagamento: ' || selected_payment.product_title_snapshot,
      selected_payment.id,
      selected_payment.subscription_id,
      'payment:' || selected_payment.id::text
    )
    on conflict (idempotency_key) do nothing
    returning id into created_transaction_id;
  end if;

  if selected_payment.subscription_id is not null then
    update public.billing_subscriptions
    set status = 'active'::public.billing_subscription_status
    where id = selected_payment.subscription_id
      and status in (
        'pending'::public.billing_subscription_status,
        'past_due'::public.billing_subscription_status
      );
  end if;

  return created_transaction_id;
end;
$$;

-- Students must create a draft first; the submission counter is server-controlled.
create function public.initialize_essay_as_draft()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status <> 'draft'::public.essay_status then
    raise exception 'A redação deve ser criada como rascunho antes do envio.';
  end if;
  new.submission_count := 0;
  new.submitted_at := null;
  return new;
end;
$$;

create trigger essays_initialize_draft
before insert on public.essays
for each row execute function public.initialize_essay_as_draft();

-- Each successful submission consumes exactly one credit. Re-submissions after
-- a correction consume another credit, with a distinct attempt number/key.
alter table public.essays
  add column submission_count integer not null default 0
  check (submission_count >= 0);

drop index if exists public.essay_credit_one_debit_per_essay_idx;

create unique index essay_credit_one_debit_per_attempt_idx
  on public.essay_credit_transactions(essay_id, idempotency_key)
  where essay_id is not null and transaction_type = 'debit';

create function public.consume_credit_on_essay_submission()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_balance bigint;
  next_attempt integer;
  new_transaction_id uuid;
  submission_key text;
begin
  if new.student_id <> old.student_id then
    raise exception 'O responsável pela redação não pode ser alterado.';
  end if;

  if new.status = 'submitted'::public.essay_status
     and old.status in (
       'draft'::public.essay_status,
       'returned'::public.essay_status
     ) then

    if (select auth.uid()) is distinct from new.student_id then
      raise exception 'Somente o próprio aluno pode enviar a redação.';
    end if;

    next_attempt := old.submission_count + 1;
    submission_key := 'essay:' || new.id::text || ':submission:' || next_attempt::text;

    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended(new.student_id::text, 3)
    );

    select coalesce(sum(t.amount_delta), 0)
      into current_balance
    from public.essay_credit_transactions t
    where t.student_id = new.student_id;

    if current_balance < 1 then
      raise exception 'Você não possui créditos disponíveis para enviar esta redação.';
    end if;

    insert into public.essay_credit_transactions (
      student_id, transaction_type, amount_delta, description,
      essay_id, idempotency_key
    ) values (
      new.student_id,
      'debit'::public.credit_transaction_kind,
      -1,
      'Envio de redação para correção — tentativa ' || next_attempt::text,
      new.id,
      submission_key
    )
    returning id into new_transaction_id;

    new.submission_count := next_attempt;
    new.submitted_at := now();
  else
    -- These fields are maintained only by the submission trigger.
    new.submission_count := old.submission_count;
    new.submitted_at := old.submitted_at;
  end if;

  return new;
end;
$$;

create trigger essays_consume_credit_before_submission
before update on public.essays
for each row execute function public.consume_credit_on_essay_submission();

revoke all on function public.confirm_billing_payment(uuid, text, timestamptz)
  from public, anon;
grant execute on function public.confirm_billing_payment(uuid, text, timestamptz)
  to authenticated, service_role;

revoke all on function public.snapshot_billing_payment_product()
  from public, anon, authenticated;
revoke all on function public.consume_credit_on_essay_submission()
  from public, anon, authenticated;

commit;
