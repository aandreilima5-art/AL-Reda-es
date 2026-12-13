-- Independent mentorship-credit wallet, PIX grants and automatic session debit/refund.
begin;

alter table public.billing_products
  add column if not exists mentorship_credits integer not null default 0
  check (mentorship_credits >= 0);

alter table public.billing_products
  drop constraint if exists billing_products_target_and_terms_check;
alter table public.billing_products
  add constraint billing_products_target_and_terms_check check (
    (product_type = 'essay_subscription'
      and course_id is null and bundle_id is null
      and essay_credits > 0 and mentorship_credits = 0 and interval_unit is not null)
    or
    (product_type = 'essay_credit_pack'
      and course_id is null and bundle_id is null
      and essay_credits > 0 and mentorship_credits = 0 and interval_unit is null)
    or
    (product_type = 'mentorship_credit_pack'
      and course_id is null and bundle_id is null
      and essay_credits = 0 and mentorship_credits > 0 and interval_unit is null)
    or
    (product_type = 'course_subscription'
      and course_id is not null and bundle_id is null
      and essay_credits = 0 and mentorship_credits = 0 and interval_unit is not null)
    or
    (product_type = 'course_bundle'
      and course_id is null and bundle_id is not null
      and essay_credits = 0 and mentorship_credits = 0 and interval_unit is not null)
  );

alter table public.billing_payments
  add column if not exists mentorship_credits_snapshot integer not null default 0
  check (mentorship_credits_snapshot >= 0);

create table public.mentorship_credit_transactions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete restrict,
  transaction_type text not null check (transaction_type in ('purchase','debit','refund','adjustment')),
  amount_delta integer not null check (amount_delta <> 0),
  description text not null,
  payment_id uuid references public.billing_payments(id) on delete restrict,
  session_id uuid references public.mentorship_sessions(id) on delete restrict,
  idempotency_key text unique,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  check (
    (transaction_type in ('purchase','refund') and amount_delta > 0)
    or (transaction_type = 'debit' and amount_delta < 0)
    or transaction_type = 'adjustment'
  )
);
create index mentorship_credit_transactions_student_idx
  on public.mentorship_credit_transactions(student_id, created_at desc);
create unique index mentorship_credit_payment_unique_idx
  on public.mentorship_credit_transactions(payment_id)
  where payment_id is not null and transaction_type = 'purchase';
create unique index mentorship_credit_session_debit_unique_idx
  on public.mentorship_credit_transactions(session_id)
  where session_id is not null and transaction_type = 'debit';
create unique index mentorship_credit_session_refund_unique_idx
  on public.mentorship_credit_transactions(session_id)
  where session_id is not null and transaction_type = 'refund';

alter table public.mentorship_credit_transactions enable row level security;
create policy mentorship_credit_transactions_read_own_or_admin
on public.mentorship_credit_transactions for select to authenticated
using (student_id = (select auth.uid()) or public.is_admin());
grant select on public.mentorship_credit_transactions to authenticated;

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
    if selected_payment.mentorship_credits_snapshot > 0 then
      select t.id into created_transaction_id
      from public.mentorship_credit_transactions t
      where t.payment_id = selected_payment.id and t.transaction_type = 'purchase';
    else
      select t.id into created_transaction_id
      from public.essay_credit_transactions t
      where t.payment_id = selected_payment.id
        and t.transaction_type in ('purchase'::public.credit_transaction_kind,'subscription_cycle'::public.credit_transaction_kind);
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

  if selected_payment.mentorship_credits_snapshot > 0 then
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended(selected_payment.student_id::text, 8702)
    );
    insert into public.mentorship_credit_transactions(
      student_id, transaction_type, amount_delta, description, payment_id, idempotency_key
    ) values (
      selected_payment.student_id, 'purchase',
      selected_payment.mentorship_credits_snapshot,
      'Créditos de mentoria liberados: ' || selected_payment.product_title_snapshot,
      selected_payment.id, 'payment:' || selected_payment.id::text
    )
    on conflict (idempotency_key) do nothing
    returning id into created_transaction_id;
  elsif selected_payment.essay_credits_snapshot > 0 then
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
      'Créditos liberados pelo pagamento: ' || selected_payment.product_title_snapshot,
      selected_payment.id, selected_payment.subscription_id,
      'payment:' || selected_payment.id::text
    )
    on conflict (idempotency_key) do nothing
    returning id into created_transaction_id;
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

create or replace function public.process_mentorship_session_credit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_student uuid;
  current_balance bigint;
begin
  select e.student_id into target_student
  from public.mentorship_enrollments e
  where e.id = new.enrollment_id and e.status = 'active';
  if target_student is null then
    raise exception 'A matrícula de mentoria não está ativa.';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(target_student::text, 8702)
  );
  select coalesce(sum(t.amount_delta),0) into current_balance
  from public.mentorship_credit_transactions t
  where t.student_id = target_student;

  if current_balance < 1 then
    raise exception 'Saldo insuficiente de créditos de mentoria. Adquira um pacote para agendar encontros.';
  end if;

  insert into public.mentorship_credit_transactions(
    student_id, transaction_type, amount_delta, description, session_id, idempotency_key, created_by
  ) values (
    target_student, 'debit', -1, 'Crédito utilizado em sessão de mentoria.',
    new.id, 'session-debit:' || new.id::text, (select auth.uid())
  );
  return new;
end;
$$;

create or replace function public.refund_mentorship_session_credit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare target_student uuid;
begin
  if old.status = 'scheduled' and new.status = 'cancelled' then
    select e.student_id into target_student
    from public.mentorship_enrollments e
    where e.id = new.enrollment_id;
    if target_student is not null then
      perform pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended(target_student::text, 8702)
      );
      insert into public.mentorship_credit_transactions(
        student_id, transaction_type, amount_delta, description, session_id, idempotency_key, created_by
      ) values (
        target_student, 'refund', 1, 'Crédito devolvido pelo cancelamento do mentor.',
        new.id, 'session-refund:' || new.id::text, (select auth.uid())
      ) on conflict (idempotency_key) do nothing;
    end if;
  end if;
  return new;
end;
$$;

create trigger mentorship_session_debit_credit
after insert on public.mentorship_sessions
for each row when (new.status = 'scheduled')
execute function public.process_mentorship_session_credit();

create trigger mentorship_session_refund_credit
after update of status on public.mentorship_sessions
for each row when (old.status = 'scheduled' and new.status = 'cancelled')
execute function public.refund_mentorship_session_credit();


create or replace function public.ensure_mentorship_credit_for_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare current_balance bigint;
begin
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(new.student_id::text, 8702)
  );
  select coalesce(sum(t.amount_delta),0) into current_balance
  from public.mentorship_credit_transactions t
  where t.student_id = new.student_id;
  if current_balance < 1 then
    raise exception 'Você precisa de pelo menos 1 crédito de mentoria para solicitar um encontro.';
  end if;
  return new;
end;
$$;

create trigger mentorship_request_requires_credit
before insert on public.mentorship_session_requests
for each row execute function public.ensure_mentorship_credit_for_request();

commit;
