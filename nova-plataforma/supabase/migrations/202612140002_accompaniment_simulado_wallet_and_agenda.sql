begin;

-- Carteira independente para acompanhamento/correção de simulados.
alter table public.billing_products
  add column if not exists accompaniment_credits integer not null default 0
  check (accompaniment_credits >= 0);

alter table public.billing_payments
  add column if not exists accompaniment_credits_snapshot integer not null default 0
  check (accompaniment_credits_snapshot >= 0);

alter table public.billing_products
  drop constraint if exists billing_products_target_and_terms_check;

alter table public.billing_products
  add constraint billing_products_target_and_terms_check check (
    (product_type = 'essay_subscription'
      and course_id is null and bundle_id is null
      and essay_credits > 0 and monitoring_credits = 0
      and mentorship_credits = 0 and accompaniment_credits = 0
      and interval_unit is not null)
    or
    (product_type = 'essay_credit_pack'
      and course_id is null and bundle_id is null
      and essay_credits >= 0 and monitoring_credits >= 0
      and mentorship_credits >= 0 and accompaniment_credits >= 0
      and essay_credits + monitoring_credits + mentorship_credits + accompaniment_credits > 0
      and interval_unit is null)
    or
    (product_type = 'mentorship_credit_pack'
      and course_id is null and bundle_id is null
      and essay_credits = 0 and monitoring_credits = 0
      and mentorship_credits > 0 and accompaniment_credits = 0
      and interval_unit is null)
    or
    (product_type = 'course_subscription'
      and course_id is not null and bundle_id is null
      and essay_credits = 0 and monitoring_credits = 0
      and mentorship_credits = 0 and accompaniment_credits = 0
      and interval_unit is not null)
    or
    (product_type = 'course_bundle'
      and course_id is null and bundle_id is not null
      and essay_credits = 0 and monitoring_credits = 0
      and mentorship_credits = 0 and accompaniment_credits = 0
      and interval_unit is not null)
  );

-- O profissional de acompanhamento é promovido pelo administrador sem alterar
-- o papel principal da conta (student/corrector/mentor).
create table if not exists public.accompaniment_monitor_profiles (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  is_enabled boolean not null default true,
  bio text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.accompaniment_wallet_transactions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete restrict,
  amount_delta integer not null check (amount_delta <> 0),
  transaction_type text not null check (transaction_type in ('purchase','debit','refund','adjustment','expiration')),
  description text not null,
  payment_id uuid references public.billing_payments(id) on delete restrict,
  idempotency_key text unique,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists accompaniment_wallet_student_idx
  on public.accompaniment_wallet_transactions(student_id, created_at desc);

create table if not exists public.accompaniment_availability_slots (
  id uuid primary key default gen_random_uuid(),
  monitor_id uuid not null references public.accompaniment_monitor_profiles(profile_id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'available' check (status in ('available','booked')),
  booked_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique(monitor_id, starts_at),
  check (ends_at > starts_at)
);
create index if not exists accompaniment_slots_start_idx
  on public.accompaniment_availability_slots(starts_at, status);

create table if not exists public.accompaniment_bookings (
  id uuid primary key default gen_random_uuid(),
  slot_id uuid not null unique references public.accompaniment_availability_slots(id) on delete restrict,
  student_id uuid not null references public.profiles(id) on delete restrict,
  monitor_id uuid not null references public.accompaniment_monitor_profiles(profile_id) on delete restrict,
  student_notes text,
  simulado_path text,
  monitor_feedback text,
  corrected_file_path text,
  status text not null default 'scheduled' check (status in ('scheduled','completed','cancelled')),
  wallet_transaction_id uuid references public.accompaniment_wallet_transactions(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists accompaniment_bookings_student_idx
  on public.accompaniment_bookings(student_id, created_at desc);
create index if not exists accompaniment_bookings_monitor_idx
  on public.accompaniment_bookings(monitor_id, status);

alter table public.accompaniment_monitor_profiles enable row level security;
alter table public.accompaniment_wallet_transactions enable row level security;
alter table public.accompaniment_availability_slots enable row level security;
alter table public.accompaniment_bookings enable row level security;

drop policy if exists accompaniment_monitor_profile_admin on public.accompaniment_monitor_profiles;
create policy accompaniment_monitor_profile_admin on public.accompaniment_monitor_profiles
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists accompaniment_monitor_profile_self on public.accompaniment_monitor_profiles;
create policy accompaniment_monitor_profile_self on public.accompaniment_monitor_profiles
  for select to authenticated using (profile_id = (select auth.uid()) and is_enabled);
drop policy if exists accompaniment_monitor_profile_read_enabled on public.accompaniment_monitor_profiles;
create policy accompaniment_monitor_profile_read_enabled on public.accompaniment_monitor_profiles
  for select to authenticated using (is_enabled = true);

drop policy if exists accompaniment_wallet_read_own_admin on public.accompaniment_wallet_transactions;
create policy accompaniment_wallet_read_own_admin on public.accompaniment_wallet_transactions
  for select to authenticated using (student_id = (select auth.uid()) or public.is_admin());

drop policy if exists accompaniment_slots_read on public.accompaniment_availability_slots;
create policy accompaniment_slots_read on public.accompaniment_availability_slots
  for select to authenticated using (
    status = 'available' or monitor_id = (select auth.uid())
    or booked_by = (select auth.uid()) or public.is_admin()
  );
drop policy if exists accompaniment_slots_admin_all on public.accompaniment_availability_slots;
create policy accompaniment_slots_admin_all on public.accompaniment_availability_slots
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists accompaniment_bookings_read_participants on public.accompaniment_bookings;
create policy accompaniment_bookings_read_participants on public.accompaniment_bookings
  for select to authenticated using (
    student_id = (select auth.uid()) or monitor_id = (select auth.uid()) or public.is_admin()
  );
drop policy if exists accompaniment_bookings_monitor_update on public.accompaniment_bookings;
create policy accompaniment_bookings_monitor_update on public.accompaniment_bookings
  for update to authenticated using (monitor_id = (select auth.uid()))
  with check (monitor_id = (select auth.uid()));

grant select on public.accompaniment_monitor_profiles,
  public.accompaniment_wallet_transactions,
  public.accompaniment_availability_slots,
  public.accompaniment_bookings to authenticated;
grant update on public.accompaniment_bookings to authenticated;
grant all on public.accompaniment_monitor_profiles,
  public.accompaniment_availability_slots,
  public.accompaniment_bookings to service_role;

-- Inclui os créditos de acompanhamento no snapshot de novos pagamentos.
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
  new.accompaniment_credits_snapshot := selected_product.accompaniment_credits;
  return new;
end;
$$;

-- Pagamentos aprovados liberam a nova carteira uma única vez.
create or replace function public.grant_accompaniment_credits_on_payment_paid()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'paid'::public.billing_payment_status
     and old.status is distinct from new.status
     and coalesce(new.accompaniment_credits_snapshot, 0) > 0 then
    insert into public.accompaniment_wallet_transactions(
      student_id, amount_delta, transaction_type, description,
      payment_id, idempotency_key, created_by
    ) values (
      new.student_id, new.accompaniment_credits_snapshot, 'purchase',
      'Créditos de acompanhamento liberados: ' || new.product_title_snapshot,
      new.id, 'payment-accompaniment:' || new.id::text, null
    ) on conflict (idempotency_key) do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists billing_payment_accompaniment_wallet on public.billing_payments;
create trigger billing_payment_accompaniment_wallet
after update of status on public.billing_payments
for each row execute function public.grant_accompaniment_credits_on_payment_paid();

-- Bolsas de 100% também liberam os créditos de acompanhamento.
create or replace function public.grant_accompaniment_credits_on_free_coupon()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare credits integer; title text;
begin
  if new.status = 'paid' then
    select p.accompaniment_credits, p.title into credits, title
    from public.billing_products p where p.id = new.product_id;
    if coalesce(credits, 0) > 0 then
      insert into public.accompaniment_wallet_transactions(
        student_id, amount_delta, transaction_type, description, idempotency_key
      ) values (
        new.student_id, credits, 'purchase',
        'Bolsa integral (' || new.code_snapshot || '): ' || title,
        'coupon-free-accompaniment:' || new.id::text
      ) on conflict (idempotency_key) do nothing;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists coupon_redemption_accompaniment_wallet on public.discount_coupon_redemptions;
create trigger coupon_redemption_accompaniment_wallet
after insert on public.discount_coupon_redemptions
for each row execute function public.grant_accompaniment_credits_on_free_coupon();

-- Promoção/desativação controlada exclusivamente pelo administrador.
create or replace function public.admin_set_accompaniment_monitor(
  target_user_id uuid,
  should_enable boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'Apenas administradores podem promover monitores.'; end if;
  if not exists (select 1 from public.profiles where id = target_user_id) then
    raise exception 'Conta não encontrada.';
  end if;
  if should_enable then
    insert into public.accompaniment_monitor_profiles(profile_id, is_enabled, created_by)
    values (target_user_id, true, (select auth.uid()))
    on conflict (profile_id) do update set is_enabled = true;
  else
    update public.accompaniment_monitor_profiles set is_enabled = false
    where profile_id = target_user_id;
    delete from public.accompaniment_availability_slots
    where monitor_id = target_user_id and status = 'available';
  end if;
end;
$$;

create or replace function public.monitor_set_accompaniment_slot(
  slot_start timestamptz,
  make_available boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare actor uuid := (select auth.uid()); slot_id uuid;
begin
  if actor is null or not exists (
    select 1 from public.accompaniment_monitor_profiles
    where profile_id = actor and is_enabled = true
  ) then raise exception 'Apenas monitores de acompanhamento habilitados podem alterar a agenda.'; end if;
  if slot_start <= now() then raise exception 'Só é possível liberar horários futuros.'; end if;
  if make_available then
    insert into public.accompaniment_availability_slots(monitor_id, starts_at, ends_at, status)
    values (actor, slot_start, slot_start + interval '30 minutes', 'available')
    on conflict (monitor_id, starts_at) do update
      set status = 'available', booked_by = null
      where public.accompaniment_availability_slots.status = 'available'
    returning id into slot_id;
    if slot_id is null then raise exception 'Esse horário já está reservado.'; end if;
  else
    delete from public.accompaniment_availability_slots
    where monitor_id = actor and starts_at = slot_start and status = 'available'
    returning id into slot_id;
  end if;
  return slot_id;
end;
$$;

create or replace function public.book_accompaniment_slot(target_slot_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  slot_row public.accompaniment_availability_slots%rowtype;
  wallet_balance bigint;
  booking_id uuid;
  debit_id uuid;
begin
  if actor is null or not exists (
    select 1 from public.profiles where id = actor and role = 'student'::public.app_role
  ) then raise exception 'Apenas alunos podem agendar acompanhamento.'; end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text, 8703));
  select * into slot_row from public.accompaniment_availability_slots
  where id = target_slot_id for update;
  if not found or slot_row.status <> 'available' then raise exception 'Esse horário não está mais disponível.'; end if;
  if slot_row.starts_at <= now() then raise exception 'Não é possível reservar um horário passado.'; end if;

  select coalesce(sum(amount_delta),0) into wallet_balance
  from public.accompaniment_wallet_transactions where student_id = actor;
  if wallet_balance < 1 then raise exception 'Você não possui créditos de acompanhamento disponíveis.'; end if;

  update public.accompaniment_availability_slots
  set status = 'booked', booked_by = actor
  where id = target_slot_id and status = 'available';
  if not found then raise exception 'Esse horário acabou de ser reservado.'; end if;

  insert into public.accompaniment_wallet_transactions(
    student_id, amount_delta, transaction_type, description, idempotency_key, created_by
  ) values (
    actor, -1, 'debit',
    'Crédito de acompanhamento utilizado em ' ||
      to_char(slot_row.starts_at at time zone 'America/Recife', 'DD/MM/YYYY HH24:MI'),
    'accompaniment-slot-debit:' || target_slot_id::text, actor
  ) returning id into debit_id;

  insert into public.accompaniment_bookings(
    slot_id, student_id, monitor_id, wallet_transaction_id
  ) values (target_slot_id, actor, slot_row.monitor_id, debit_id)
  returning id into booking_id;
  return booking_id;
end;
$$;

revoke all on function public.admin_set_accompaniment_monitor(uuid, boolean) from public, anon;
grant execute on function public.admin_set_accompaniment_monitor(uuid, boolean) to authenticated;
revoke all on function public.monitor_set_accompaniment_slot(timestamptz, boolean) from public, anon;
grant execute on function public.monitor_set_accompaniment_slot(timestamptz, boolean) to authenticated;
revoke all on function public.book_accompaniment_slot(uuid) from public, anon;
grant execute on function public.book_accompaniment_slot(uuid) to authenticated;
revoke all on function public.snapshot_billing_payment_product() from public, anon, authenticated;
revoke all on function public.grant_accompaniment_credits_on_payment_paid() from public, anon, authenticated;
revoke all on function public.grant_accompaniment_credits_on_free_coupon() from public, anon, authenticated;

commit;
