-- Cupons de desconto e bolsas integrais para a Redações S.A.
begin;

create table public.discount_coupons (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  discount_percent integer not null check (discount_percent between 1 and 100),
  max_redemptions integer check (max_redemptions is null or max_redemptions > 0),
  starts_at timestamptz,
  expires_at timestamptz,
  is_active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint discount_coupons_code_format check (code ~ '^[A-Z0-9_-]{3,40}$'),
  constraint discount_coupons_dates check (expires_at is null or starts_at is null or expires_at > starts_at)
);

create table public.discount_coupon_redemptions (
  id uuid primary key default gen_random_uuid(),
  coupon_id uuid not null references public.discount_coupons(id) on delete restrict,
  student_id uuid not null references public.profiles(id) on delete restrict,
  product_id uuid not null references public.billing_products(id) on delete restrict,
  payment_id uuid references public.billing_payments(id) on delete restrict,
  code_snapshot text not null,
  discount_percent integer not null check (discount_percent between 1 and 100),
  original_amount numeric(10,2) not null check (original_amount > 0),
  discount_amount numeric(10,2) not null check (discount_amount >= 0),
  final_amount numeric(10,2) not null check (final_amount >= 0),
  status text not null check (status in ('pending','paid','cancelled')),
  created_at timestamptz not null default now(),
  unique (payment_id)
);
create unique index discount_coupon_one_active_redemption_per_student
  on public.discount_coupon_redemptions(coupon_id, student_id)
  where status in ('pending','paid');

alter table public.billing_payments
  add column coupon_id uuid references public.discount_coupons(id) on delete set null,
  add column coupon_code_snapshot text,
  add column discount_percent_snapshot integer not null default 0
    check (discount_percent_snapshot between 0 and 100),
  add column discount_amount_snapshot numeric(10,2) not null default 0
    check (discount_amount_snapshot >= 0);

create index discount_coupon_redemptions_coupon_idx
  on public.discount_coupon_redemptions(coupon_id, status);
create index discount_coupon_redemptions_student_idx
  on public.discount_coupon_redemptions(student_id, created_at desc);

alter table public.discount_coupons enable row level security;
alter table public.discount_coupon_redemptions enable row level security;

create policy discount_coupons_admin_all
on public.discount_coupons for all to authenticated
using (public.is_admin()) with check (public.is_admin());

create policy discount_coupon_redemptions_read_own_or_admin
on public.discount_coupon_redemptions for select to authenticated
using (student_id = (select auth.uid()) or public.is_admin());

grant select, insert, update, delete on public.discount_coupons to authenticated;
grant select on public.discount_coupon_redemptions to authenticated;
revoke insert, update, delete on public.discount_coupon_redemptions from anon, authenticated;

create or replace function public.snapshot_billing_payment_product()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  selected_product public.billing_products%rowtype;
  calculated_discount numeric(10,2);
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

  if coalesce(new.discount_percent_snapshot, 0) not between 0 and 99 then
    raise exception 'Percentual de desconto inválido para pagamento com PIX.';
  end if;
  calculated_discount := round(selected_product.price * coalesce(new.discount_percent_snapshot, 0) / 100.0, 2);
  new.discount_amount_snapshot := calculated_discount;
  new.amount := selected_product.price - calculated_discount;
  new.currency := selected_product.currency;
  new.product_title_snapshot := selected_product.title;
  new.product_type_snapshot := selected_product.product_type;
  new.essay_credits_snapshot := selected_product.essay_credits;
  new.monitoring_credits_snapshot := selected_product.monitoring_credits;
  new.mentorship_credits_snapshot := selected_product.mentorship_credits;
  return new;
end;
$$;

create or replace function public.sync_coupon_redemption_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status is distinct from old.status then
    update public.discount_coupon_redemptions
    set status = case
      when new.status = 'paid'::public.billing_payment_status then 'paid'
      when new.status in ('cancelled','failed','refunded') then 'cancelled'
      else status
    end
    where payment_id = new.id;
  end if;
  return new;
end;
$$;

create trigger billing_payment_coupon_status
after update of status on public.billing_payments
for each row execute function public.sync_coupon_redemption_status();

drop function if exists public.submit_manual_pix_payment(uuid, text);

create function public.submit_manual_pix_payment(
  target_product_id uuid,
  target_receipt_path text,
  target_coupon_code text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  selected_product public.billing_products%rowtype;
  selected_coupon public.discount_coupons%rowtype;
  normalized_code text := upper(nullif(btrim(target_coupon_code), ''));
  calculated_discount numeric(10,2) := 0;
  final_amount numeric(10,2);
  created_payment_id uuid;
  created_redemption_id uuid;
  used_count bigint;
begin
  if current_user_id is null then
    raise exception 'Entre na sua conta para continuar.';
  end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = current_user_id and p.role = 'student'::public.app_role
  ) then
    raise exception 'Apenas contas de aluno podem solicitar a compra.';
  end if;

  select * into selected_product
  from public.billing_products p
  where p.id = target_product_id and p.is_active = true
  for share;
  if not found then raise exception 'Plano não encontrado ou indisponível.'; end if;

  if normalized_code is not null then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(normalized_code, 441));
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
      where r.coupon_id = selected_coupon.id and r.student_id = current_user_id
        and r.status in ('pending','paid')
    ) then
      raise exception 'Você já utilizou ou possui uma solicitação pendente deste cupom.';
    end if;
    select count(*) into used_count
    from public.discount_coupon_redemptions r
    where r.coupon_id = selected_coupon.id and r.status in ('pending','paid');
    if selected_coupon.max_redemptions is not null and used_count >= selected_coupon.max_redemptions then
      raise exception 'Este cupom atingiu o limite de utilizações.';
    end if;
    calculated_discount := round(selected_product.price * selected_coupon.discount_percent / 100.0, 2);
  end if;

  final_amount := selected_product.price - calculated_discount;

  if final_amount > 0 then
    if target_receipt_path is null
       or split_part(target_receipt_path, '/', 1) <> current_user_id::text
       or length(target_receipt_path) > 500
       or not exists (
         select 1 from storage.objects o
         where o.bucket_id = 'pix-proofs' and o.name = target_receipt_path
       ) then
      raise exception 'Envie um comprovante PIX válido de até 5 MB.';
    end if;

    insert into public.billing_payments (
      student_id, product_id, provider, status, amount, currency,
      product_title_snapshot, product_type_snapshot, essay_credits_snapshot,
      monitoring_credits_snapshot, mentorship_credits_snapshot, receipt_path,
      coupon_id, coupon_code_snapshot, discount_percent_snapshot, discount_amount_snapshot
    ) values (
      current_user_id, selected_product.id, 'manual_pix',
      'pending'::public.billing_payment_status, final_amount, selected_product.currency,
      selected_product.title, selected_product.product_type, selected_product.essay_credits,
      selected_product.monitoring_credits, selected_product.mentorship_credits, target_receipt_path,
      selected_coupon.id, selected_coupon.code, coalesce(selected_coupon.discount_percent,0), calculated_discount
    ) returning id into created_payment_id;

    if normalized_code is not null then
      insert into public.discount_coupon_redemptions (
        coupon_id, student_id, product_id, payment_id, code_snapshot,
        discount_percent, original_amount, discount_amount, final_amount, status
      ) values (
        selected_coupon.id, current_user_id, selected_product.id, created_payment_id,
        selected_coupon.code, selected_coupon.discount_percent, selected_product.price,
        calculated_discount, final_amount, 'pending'
      );
    end if;
    return created_payment_id;
  end if;

  -- Bolsa de 100%: concede os créditos em uma única transação, sem PIX.
  insert into public.discount_coupon_redemptions (
    coupon_id, student_id, product_id, code_snapshot, discount_percent,
    original_amount, discount_amount, final_amount, status
  ) values (
    selected_coupon.id, current_user_id, selected_product.id, selected_coupon.code,
    selected_coupon.discount_percent, selected_product.price, calculated_discount, 0, 'paid'
  ) returning id into created_redemption_id;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(current_user_id::text, 8702)
  );

  if selected_product.essay_credits > 0 then
    insert into public.essay_credit_transactions (
      student_id, transaction_type, amount_delta, description, idempotency_key
    ) values (
      current_user_id, 'purchase'::public.credit_transaction_kind,
      selected_product.essay_credits, 'Bolsa integral (' || selected_coupon.code || '): ' || selected_product.title,
      'coupon-free-essay:' || created_redemption_id::text
    );
  end if;
  if selected_product.monitoring_credits > 0 then
    insert into public.monitoring_wallet_transactions (
      student_id, transaction_type, amount_delta, description, idempotency_key
    ) values (
      current_user_id, 'purchase', selected_product.monitoring_credits,
      'Bolsa integral (' || selected_coupon.code || '): ' || selected_product.title,
      'coupon-free-monitoring:' || created_redemption_id::text
    );
  end if;
  if selected_product.mentorship_credits > 0 then
    insert into public.mentorship_credit_transactions (
      student_id, transaction_type, amount_delta, description, idempotency_key
    ) values (
      current_user_id, 'purchase', selected_product.mentorship_credits,
      'Bolsa integral (' || selected_coupon.code || '): ' || selected_product.title,
      'coupon-free-mentorship:' || created_redemption_id::text
    );
  end if;

  return created_redemption_id;
end;
$$;

revoke all on function public.submit_manual_pix_payment(uuid, text, text) from public, anon;
grant execute on function public.submit_manual_pix_payment(uuid, text, text) to authenticated;
revoke all on function public.snapshot_billing_payment_product() from public, anon, authenticated;
revoke all on function public.sync_coupon_redemption_status() from public, anon, authenticated;

commit;
