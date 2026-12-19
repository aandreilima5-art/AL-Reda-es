-- Checkout, commercial snapshots and monthly mentorship credit releases for payment options.
begin;

alter table public.billing_payments
  add column if not exists mentorship_agreement_id uuid references public.mentorship_agreements(id) on delete set null,
  add column if not exists mentorship_terms_acceptance_id uuid references public.mentorship_terms_acceptances(id) on delete set null;

-- A single annual purchase releases month one at payment confirmation; later
-- months are released by the due-schedule function below.
drop index if exists public.mentorship_credit_payment_unique_idx;

create or replace function public.snapshot_billing_payment_product()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  selected_product public.billing_products%rowtype;
  selected_option public.billing_product_payment_options%rowtype;
  selected_subscription public.billing_subscriptions%rowtype;
  base_amount numeric(10,2);
  selected_discount integer;
begin
  select * into selected_product
  from public.billing_products p
  where p.id = new.product_id and (p.is_active = true or new.subscription_id is not null);
  if not found then raise exception 'Produto não encontrado ou indisponível.'; end if;

  if new.payment_option_id is not null then
    select * into selected_option
    from public.billing_product_payment_options o
    where o.id = new.payment_option_id
      and o.product_id = new.product_id
      and (o.is_active = true or new.subscription_id is not null);
    if not found then raise exception 'Modalidade de pagamento indisponível.'; end if;
    if selected_product.mentorship_credits < 1
       or selected_product.display_location not in ('mentoria','both') then
      raise exception 'A modalidade não pertence a um plano de mentoria.';
    end if;
    new.payment_option_title_snapshot := selected_option.title;
    new.payment_option_code_snapshot := selected_option.code;
    if new.subscription_id is not null then
      select * into selected_subscription
      from public.billing_subscriptions s
      where s.id = new.subscription_id and s.student_id = new.student_id
        and s.product_id = new.product_id and s.payment_option_id = new.payment_option_id;
      if not found then raise exception 'Assinatura recorrente incompatível com a modalidade de mentoria.'; end if;
      base_amount := selected_subscription.price_snapshot;
      new.discount_percent_snapshot := selected_subscription.discount_percent_snapshot;
      new.discount_amount_snapshot := selected_subscription.discount_amount_snapshot;
      new.mentorship_monthly_credits_snapshot := selected_subscription.mentorship_monthly_credits_snapshot;
      new.mentorship_credits_snapshot := selected_subscription.mentorship_monthly_credits_snapshot;
    else
      base_amount := case when selected_option.is_on_sale then selected_option.sale_price else selected_option.price end;
      new.mentorship_monthly_credits_snapshot := selected_option.monthly_mentorship_credits;
      new.mentorship_credits_snapshot := selected_option.monthly_mentorship_credits;
    end if;
  else
    base_amount := selected_product.price;
    new.mentorship_monthly_credits_snapshot := 0;
  end if;

  if new.subscription_id is not null and not exists (
    select 1 from public.billing_subscriptions s
    where s.id = new.subscription_id
      and s.student_id = new.student_id
      and s.product_id = new.product_id
  ) then raise exception 'A assinatura não corresponde ao aluno e ao produto.'; end if;

  selected_discount := coalesce(new.discount_percent_snapshot, 0);
  if selected_discount not between 0 and 99 then
    raise exception 'Percentual de desconto inválido para pagamento.';
  end if;
  if new.subscription_id is null then
    new.discount_amount_snapshot := round(base_amount * selected_discount / 100.0, 2);
    new.amount := base_amount - new.discount_amount_snapshot;
  else
    new.amount := base_amount;
  end if;
  if new.amount <= 0 then raise exception 'O valor final precisa ser maior que zero.'; end if;
  new.currency := selected_product.currency;
  new.product_title_snapshot := selected_product.title;
  new.product_type_snapshot := selected_product.product_type;
  new.essay_credits_snapshot := case when new.payment_option_id is null then selected_product.essay_credits else 0 end;
  new.monitoring_credits_snapshot := case when new.payment_option_id is null then selected_product.monitoring_credits else 0 end;
  new.accompaniment_credits_snapshot := case when new.payment_option_id is null then selected_product.accompaniment_credits else 0 end;
  new.private_lesson_credits_snapshot := case when new.payment_option_id is null then selected_product.private_lesson_credits else 0 end;
  new.interactive_monitoring_credits_snapshot := case when new.payment_option_id is null then selected_product.interactive_monitoring_credits else 0 end;
  return new;
end;
$$;

create or replace function public.snapshot_billing_subscription_product()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  selected_product public.billing_products%rowtype;
  selected_option public.billing_product_payment_options%rowtype;
  base_amount numeric(10,2);
begin
  select * into selected_product from public.billing_products p where p.id = new.product_id;
  if not found then raise exception 'Produto de assinatura não encontrado.'; end if;

  if new.payment_option_id is not null then
    select * into selected_option from public.billing_product_payment_options o
    where o.id = new.payment_option_id and o.product_id = new.product_id;
    if not found or selected_option.code not in ('monthly_recurring','annual_recurring') then
      raise exception 'A modalidade não permite assinatura recorrente.';
    end if;
    base_amount := case when selected_option.is_on_sale then selected_option.sale_price else selected_option.price end;
    new.product_title_snapshot := selected_product.title;
    new.product_type_snapshot := selected_product.product_type;
    new.price_snapshot := base_amount - round(base_amount * coalesce(new.discount_percent_snapshot,0) / 100.0, 2);
    new.currency_snapshot := selected_product.currency;
    new.essay_credits_snapshot := 0;
    new.interval_unit_snapshot := 'month'::public.billing_interval;
    new.interval_count_snapshot := 1;
    new.payment_option_title_snapshot := selected_option.title;
    new.payment_option_code_snapshot := selected_option.code;
    new.mentorship_monthly_credits_snapshot := selected_option.monthly_mentorship_credits;
    new.commitment_months_snapshot := selected_option.commitment_months;
    new.discount_amount_snapshot := round(base_amount * coalesce(new.discount_percent_snapshot,0) / 100.0, 2);
    return new;
  end if;

  if selected_product.product_type not in (
    'essay_subscription'::public.billing_product_kind,
    'course_subscription'::public.billing_product_kind,
    'course_bundle'::public.billing_product_kind
  ) then
    raise exception 'O produto selecionado não é uma assinatura.';
  end if;
  new.product_title_snapshot := selected_product.title;
  new.product_type_snapshot := selected_product.product_type;
  new.price_snapshot := selected_product.price - round(selected_product.price * coalesce(new.discount_percent_snapshot,0) / 100.0, 2);
  new.currency_snapshot := selected_product.currency;
  new.essay_credits_snapshot := selected_product.essay_credits;
  new.interval_unit_snapshot := selected_product.interval_unit;
  new.interval_count_snapshot := selected_product.interval_count;
  new.discount_amount_snapshot := round(selected_product.price * coalesce(new.discount_percent_snapshot,0) / 100.0, 2);
  return new;
end;
$$;

-- Do not attach unrelated product wallets to a mentorship-only payment option.
create or replace function public.snapshot_new_wallets_billing_payment()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.payment_option_id is not null then
    new.private_lesson_credits_snapshot := 0;
    new.interactive_monitoring_credits_snapshot := 0;
  else
    select p.private_lesson_credits, p.interactive_monitoring_credits
      into new.private_lesson_credits_snapshot, new.interactive_monitoring_credits_snapshot
    from public.billing_products p where p.id = new.product_id;
  end if;
  return new;
end;
$$;
revoke all on function public.snapshot_new_wallets_billing_payment() from public, anon, authenticated;

create or replace function public.create_asaas_mentorship_checkout_order(
  target_payment_option_id uuid,
  target_coupon_code text default null,
  target_agreement_id uuid default null,
  target_terms_acceptance_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  selected_option public.billing_product_payment_options%rowtype;
  selected_product public.billing_products%rowtype;
  selected_coupon public.discount_coupons%rowtype;
  normalized_code text := upper(nullif(btrim(target_coupon_code), ''));
  selected_discount integer := 0;
  base_amount numeric(10,2);
  discount_amount numeric(10,2);
  final_amount numeric(10,2);
  used_count bigint;
  created_payment_id uuid;
  created_subscription_id uuid;
  created_redemption_id uuid;
  month_number integer;
  mode text;
begin
  if current_user_id is null then raise exception 'Entre na sua conta para continuar.'; end if;
  if not exists (select 1 from public.profiles p where p.id = current_user_id and p.role in ('account'::public.app_role,'student'::public.app_role)) then
    raise exception 'Esta conta não está autorizada a realizar compras.';
  end if;

  select * into selected_option
  from public.billing_product_payment_options o
  where o.id = target_payment_option_id and o.is_active = true
  for share;
  if not found then raise exception 'Modalidade não encontrada ou indisponível.'; end if;
  select * into selected_product from public.billing_products p
  where p.id = selected_option.product_id and p.is_active = true
  for share;
  if not found or selected_product.mentorship_credits < 1
     or selected_product.display_location not in ('mentoria','both') then
    raise exception 'Plano de mentoria indisponível.';
  end if;

  if selected_option.requires_contract then
    if target_agreement_id is null or not exists (
      select 1 from public.mentorship_agreements a
      where a.id = target_agreement_id and a.student_id = current_user_id
        and a.product_id = selected_product.id and a.payment_option_id = selected_option.id
        and a.status = 'signed'
    ) then raise exception 'Assine o contrato anual antes de continuar.'; end if;
  else
    if target_terms_acceptance_id is null or not exists (
      select 1 from public.mentorship_terms_acceptances t
      where t.id = target_terms_acceptance_id and t.student_id = current_user_id
        and t.product_id = selected_product.id and t.payment_option_id = selected_option.id
    ) then raise exception 'Aceite os termos da modalidade mensal antes de continuar.'; end if;
  end if;

  mode := case when selected_option.code in ('monthly_recurring','annual_recurring') then 'recurring'
               when selected_option.code = 'annual_installment' then 'installment'
               else 'detached' end;
  base_amount := case when selected_option.is_on_sale then selected_option.sale_price else selected_option.price end;

  if normalized_code is not null then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(normalized_code, 441));
    select * into selected_coupon from public.discount_coupons c
    where c.code = normalized_code and c.is_active = true for update;
    if not found then raise exception 'Cupom inválido ou inativo.'; end if;
    if selected_coupon.starts_at is not null and selected_coupon.starts_at > now() then raise exception 'Este cupom ainda não está disponível.'; end if;
    if selected_coupon.expires_at is not null and selected_coupon.expires_at <= now() then raise exception 'Este cupom expirou.'; end if;
    if exists (select 1 from public.discount_coupon_redemptions r where r.coupon_id=selected_coupon.id and r.student_id=current_user_id and r.status in ('pending','paid')) then
      raise exception 'Você já utilizou ou possui uma solicitação pendente deste cupom.';
    end if;
    select count(*) into used_count from public.discount_coupon_redemptions r where r.coupon_id=selected_coupon.id and r.status in ('pending','paid');
    if selected_coupon.max_redemptions is not null and used_count >= selected_coupon.max_redemptions then raise exception 'Este cupom atingiu o limite de utilizações.'; end if;
    selected_discount := selected_coupon.discount_percent;
  end if;

  if selected_discount = 100 then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(current_user_id::text, 8702));
    insert into public.discount_coupon_redemptions (
      coupon_id, student_id, product_id, code_snapshot, discount_percent,
      original_amount, discount_amount, final_amount, status
    ) values (
      selected_coupon.id, current_user_id, selected_product.id, selected_coupon.code,
      100, base_amount, base_amount, 0, 'paid'
    ) returning id into created_redemption_id;

    update public.profiles set role = 'student'::public.app_role
    where id = current_user_id and role = 'account'::public.app_role;

    insert into public.mentorship_credit_transactions (
      student_id, transaction_type, amount_delta, description, idempotency_key
    ) values (
      current_user_id, 'purchase', selected_option.monthly_mentorship_credits,
      'Bolsa integral (' || selected_coupon.code || '): primeiro mês de mentoria — ' || selected_product.title,
      'coupon-mentorship:' || created_redemption_id::text || ':1'
    ) on conflict (idempotency_key) do nothing;

    if selected_option.commitment_months = 12 then
      for month_number in 2..12 loop
        insert into public.mentorship_credit_release_schedule (
          student_id, payment_id, coupon_redemption_id, payment_option_id,
          release_month, credits, release_at
        ) values (
          current_user_id, null, created_redemption_id, selected_option.id,
          month_number, selected_option.monthly_mentorship_credits,
          now() + ((month_number - 1) * interval '1 month')
        ) on conflict (coupon_redemption_id, release_month) do nothing;
      end loop;
    end if;

    insert into public.mentorship_enrollments (
      student_id, mentor_id, status, billing_product_id, created_by, starts_at
    )
    select current_user_id, null, 'pending', selected_product.id, current_user_id, null
    where not exists (
      select 1 from public.mentorship_enrollments e
      where e.student_id = current_user_id and e.billing_product_id = selected_product.id
        and e.status in ('pending','active')
    );

    return jsonb_build_object(
      'scholarship', true, 'payment_id', null, 'subscription_id', null,
      'amount', 0, 'original_amount', base_amount, 'discount_percent', 100,
      'discount_amount', base_amount, 'coupon_code', selected_coupon.code,
      'payment_mode', mode, 'option_code', selected_option.code,
      'monthly_mentorship_credits', selected_option.monthly_mentorship_credits
    );
  end if;

  discount_amount := round(base_amount * selected_discount / 100.0, 2);
  final_amount := base_amount - discount_amount;
  if final_amount <= 0 then raise exception 'O valor final precisa ser maior que zero.'; end if;

  if mode = 'recurring' then
    insert into public.billing_subscriptions (
      student_id, product_id, provider, status, payment_mode,
      coupon_id, coupon_code_snapshot, discount_percent_snapshot, discount_amount_snapshot,
      payment_option_id, payment_option_title_snapshot, payment_option_code_snapshot,
      mentorship_monthly_credits_snapshot, commitment_months_snapshot
    ) values (
      current_user_id, selected_product.id, 'asaas', 'pending'::public.billing_subscription_status, 'recurring',
      selected_coupon.id, selected_coupon.code, selected_discount, discount_amount,
      selected_option.id, selected_option.title, selected_option.code,
      selected_option.monthly_mentorship_credits, selected_option.commitment_months
    ) returning id into created_subscription_id;
  end if;

  insert into public.billing_payments (
    student_id, product_id, subscription_id, provider, status, amount, currency,
    product_title_snapshot, product_type_snapshot, mentorship_credits_snapshot,
    payment_mode, coupon_id, coupon_code_snapshot, discount_percent_snapshot,
    discount_amount_snapshot, payment_option_id, payment_option_title_snapshot,
    payment_option_code_snapshot, mentorship_monthly_credits_snapshot,
    mentorship_agreement_id, mentorship_terms_acceptance_id
  ) values (
    current_user_id, selected_product.id, created_subscription_id, 'asaas',
    'pending'::public.billing_payment_status, final_amount, selected_product.currency,
    selected_product.title, selected_product.product_type, selected_option.monthly_mentorship_credits,
    mode, selected_coupon.id, selected_coupon.code, selected_discount, discount_amount,
    selected_option.id, selected_option.title, selected_option.code,
    selected_option.monthly_mentorship_credits, target_agreement_id, target_terms_acceptance_id
  ) returning id into created_payment_id;

  if normalized_code is not null then
    insert into public.discount_coupon_redemptions (
      coupon_id, student_id, product_id, payment_id, code_snapshot,
      discount_percent, original_amount, discount_amount, final_amount, status
    ) values (
      selected_coupon.id, current_user_id, selected_product.id, created_payment_id,
      selected_coupon.code, selected_discount, base_amount, discount_amount, final_amount, 'pending'
    );
  end if;

  return jsonb_build_object(
    'payment_id', created_payment_id,
    'subscription_id', created_subscription_id,
    'amount', final_amount,
    'original_amount', base_amount,
    'discount_percent', selected_discount,
    'discount_amount', discount_amount,
    'coupon_code', selected_coupon.code,
    'payment_mode', mode,
    'option_code', selected_option.code,
    'installment_count', selected_option.installment_count,
    'monthly_mentorship_credits', selected_option.monthly_mentorship_credits
  );
end;
$$;

revoke all on function public.create_asaas_mentorship_checkout_order(uuid,text,uuid,uuid) from public, anon;
grant execute on function public.create_asaas_mentorship_checkout_order(uuid,text,uuid,uuid) to authenticated;

-- A recurring subscription creates one enrollment, not one new enrollment per monthly charge.
create or replace function public.create_mentorship_enrollment_after_payment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_mentor uuid;
begin
  if new.status <> 'paid'::public.billing_payment_status
     or coalesce(new.mentorship_credits_snapshot, 0) <= 0 then
    return new;
  end if;

  if new.subscription_id is not null and exists (
    select 1
    from public.mentorship_enrollments e
    join public.billing_payments p on p.id = e.billing_payment_id
    where p.subscription_id = new.subscription_id
  ) then
    return new;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(new.student_id::text, 8719)
  );
  select e.mentor_id into current_mentor
  from public.mentorship_enrollments e
  where e.student_id = new.student_id and e.status = 'active'
    and e.mentor_id is not null
  order by e.created_at desc limit 1;

  insert into public.mentorship_enrollments (
    student_id, mentor_id, status, billing_payment_id, billing_product_id,
    created_by, starts_at
  ) values (
    new.student_id, current_mentor,
    case when current_mentor is null then 'pending' else 'active' end,
    new.id, new.product_id, new.student_id,
    case when current_mentor is null then null else coalesce(new.paid_at, now()) end
  )
  on conflict (billing_payment_id) where billing_payment_id is not null do nothing;
  return new;
end;
$$;

-- Allow scholarship enrollments to select a mentor without a fake payment record.
create or replace function public.student_select_mentorship_mentor(
  target_enrollment_id uuid,
  target_mentor_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  student uuid := (select auth.uid());
  selected_enrollment uuid;
begin
  if student is null then raise exception 'Faça login para escolher seu mentor.'; end if;
  if not exists (
    select 1 from public.mentor_profiles mp
    where mp.profile_id = target_mentor_id and mp.is_enabled = true
  ) or not exists (
    select 1 from public.mentor_public_profiles mpp where mpp.mentor_id = target_mentor_id
  ) then raise exception 'Este mentor não está disponível para escolha.'; end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(student::text, 8719));
  if exists (
    select 1 from public.mentorship_enrollments e
    where e.student_id = student and e.status = 'active' and e.mentor_id is not null
  ) then raise exception 'Você já possui um mentor vinculado. Solicite à equipe uma alteração, se necessário.'; end if;

  select e.id into selected_enrollment
  from public.mentorship_enrollments e
  where e.id = target_enrollment_id and e.student_id = student and e.status = 'pending'
    and (
      e.billing_payment_id is not null
      or exists (
        select 1 from public.discount_coupon_redemptions r
        where r.student_id = e.student_id and r.product_id = e.billing_product_id
          and r.status = 'paid' and r.discount_percent = 100
      )
    )
  for update;
  if selected_enrollment is null then raise exception 'Matrícula pendente não encontrada.'; end if;

  update public.mentorship_enrollments
  set mentor_id = target_mentor_id, status = 'active',
      starts_at = coalesce(starts_at, now()), updated_at = now()
  where id = selected_enrollment and student_id = student and status = 'pending';
  return selected_enrollment;
end;
$$;

revoke all on function public.student_select_mentorship_mentor(uuid,uuid) from public, anon;
grant execute on function public.student_select_mentorship_mentor(uuid,uuid) to authenticated;

create or replace function public.release_due_mentorship_credits()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  due_row public.mentorship_credit_release_schedule%rowtype;
  released_count integer := 0;
begin
  if coalesce((select auth.role()), '') <> 'service_role' and not public.is_admin() then
    raise exception 'Apenas o servidor pode liberar créditos programados.';
  end if;
  for due_row in
    select * from public.mentorship_credit_release_schedule
    where released_at is null and release_at <= now()
    order by release_at
    for update skip locked
  loop
    insert into public.mentorship_credit_transactions (
      student_id, transaction_type, amount_delta, description,
      payment_id, idempotency_key
    ) values (
      due_row.student_id, 'purchase', due_row.credits,
      'Créditos de mentoria do mês ' || due_row.release_month::text,
      due_row.payment_id,
      case when due_row.payment_id is not null
        then 'payment-mentorship-release:' || due_row.payment_id::text || ':' || due_row.release_month::text
        else 'coupon-mentorship-release:' || due_row.coupon_redemption_id::text || ':' || due_row.release_month::text
      end
    ) on conflict (idempotency_key) do nothing;
    update public.mentorship_credit_release_schedule
      set released_at = now() where id = due_row.id and released_at is null;
    released_count := released_count + 1;
  end loop;
  return released_count;
end;
$$;
revoke all on function public.release_due_mentorship_credits() from public, anon;
grant execute on function public.release_due_mentorship_credits() to service_role, authenticated;

create or replace function public.schedule_annual_mentorship_credit_releases()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare month_number integer;
begin
  if new.status = 'paid'::public.billing_payment_status
     and old.status is distinct from new.status
     and new.payment_option_code_snapshot in ('annual_installment','annual_upfront')
     and new.mentorship_monthly_credits_snapshot > 0 then
    for month_number in 2..12 loop
      insert into public.mentorship_credit_release_schedule (
        student_id, payment_id, payment_option_id, release_month, credits, release_at
      ) values (
        new.student_id, new.id, new.payment_option_id, month_number,
        new.mentorship_monthly_credits_snapshot,
        coalesce(new.paid_at, now()) + ((month_number - 1) * interval '1 month')
      ) on conflict (payment_id, release_month) do nothing;
    end loop;
  end if;
  return new;
end;
$$;
drop trigger if exists billing_payment_schedule_mentorship_credits on public.billing_payments;
create trigger billing_payment_schedule_mentorship_credits
after update of status on public.billing_payments
for each row execute function public.schedule_annual_mentorship_credit_releases();

commit;
