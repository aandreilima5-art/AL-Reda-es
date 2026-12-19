begin;

create or replace function public.admin_adjust_private_lesson_credits(
  target_student_id uuid,
  credits_delta integer,
  adjustment_reason text,
  request_key text
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare actor uuid := (select auth.uid()); result_id uuid; current_balance bigint;
begin
  if actor is null or not public.is_admin() then
    raise exception 'Apenas administradores podem ajustar créditos.';
  end if;
  if target_student_id is null or credits_delta is null or credits_delta = 0
     or abs(credits_delta) > 500 then
    raise exception 'Quantidade de créditos inválida.';
  end if;
  if length(btrim(coalesce(adjustment_reason,''))) < 4
     or length(adjustment_reason) > 240 then
    raise exception 'Informe um motivo entre 4 e 240 caracteres.';
  end if;
  if request_key is null or length(request_key) < 8 then
    raise exception 'Chave de solicitação inválida.';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(target_student_id::text, 8711)
  );
  if exists(select 1 from public.private_lesson_wallet_transactions where idempotency_key=request_key) then
    select id into result_id from public.private_lesson_wallet_transactions where idempotency_key=request_key;
    return result_id;
  end if;
  select coalesce(sum(amount_delta),0) into current_balance
  from public.private_lesson_wallet_transactions where student_id=target_student_id;
  if current_balance + credits_delta < 0 then
    raise exception 'O ajuste deixaria o saldo de aulas particulares negativo.';
  end if;
  insert into public.private_lesson_wallet_transactions(
    student_id, amount_delta, transaction_type, description, idempotency_key, created_by
  ) values (
    target_student_id, credits_delta, 'adjustment', btrim(adjustment_reason), request_key, actor
  ) returning id into result_id;
  return result_id;
end;
$$;

create or replace function public.admin_adjust_interactive_monitoring_credits(
  target_student_id uuid,
  credits_delta integer,
  adjustment_reason text,
  request_key text
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare actor uuid := (select auth.uid()); result_id uuid; current_balance bigint;
begin
  if actor is null or not public.is_admin() then
    raise exception 'Apenas administradores podem ajustar créditos.';
  end if;
  if target_student_id is null or credits_delta is null or credits_delta = 0
     or abs(credits_delta) > 500 then
    raise exception 'Quantidade de créditos inválida.';
  end if;
  if length(btrim(coalesce(adjustment_reason,''))) < 4
     or length(adjustment_reason) > 240 then
    raise exception 'Informe um motivo entre 4 e 240 caracteres.';
  end if;
  if request_key is null or length(request_key) < 8 then
    raise exception 'Chave de solicitação inválida.';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(target_student_id::text, 8712)
  );
  if exists(select 1 from public.interactive_monitoring_wallet_transactions where idempotency_key=request_key) then
    select id into result_id from public.interactive_monitoring_wallet_transactions where idempotency_key=request_key;
    return result_id;
  end if;
  select coalesce(sum(amount_delta),0) into current_balance
  from public.interactive_monitoring_wallet_transactions where student_id=target_student_id;
  if current_balance + credits_delta < 0 then
    raise exception 'O ajuste deixaria o saldo de monitoria interativa negativo.';
  end if;
  insert into public.interactive_monitoring_wallet_transactions(
    student_id, amount_delta, transaction_type, description, idempotency_key, created_by
  ) values (
    target_student_id, credits_delta, 'adjustment', btrim(adjustment_reason), request_key, actor
  ) returning id into result_id;
  return result_id;
end;
$$;

revoke all on function public.admin_adjust_private_lesson_credits(uuid,integer,text,text) from public, anon;
revoke all on function public.admin_adjust_interactive_monitoring_credits(uuid,integer,text,text) from public, anon;
grant execute on function public.admin_adjust_private_lesson_credits(uuid,integer,text,text) to authenticated;
grant execute on function public.admin_adjust_interactive_monitoring_credits(uuid,integer,text,text) to authenticated;

-- Preenche os snapshots das duas novas carteiras sem substituir a função
-- de snapshot já utilizada pelo PIX e pelo checkout Asaas.
create or replace function public.snapshot_new_wallets_billing_payment()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  select p.private_lesson_credits, p.interactive_monitoring_credits
    into new.private_lesson_credits_snapshot, new.interactive_monitoring_credits_snapshot
  from public.billing_products p
  where p.id = new.product_id;
  return new;
end;
$$;

drop trigger if exists zzz_snapshot_new_wallets_billing_payment on public.billing_payments;
create trigger zzz_snapshot_new_wallets_billing_payment
before insert or update of product_id on public.billing_payments
for each row execute function public.snapshot_new_wallets_billing_payment();

revoke all on function public.snapshot_new_wallets_billing_payment() from public, anon, authenticated;


-- Bolsas integrais são registradas como resgate pago sem billing_payment.
-- Concede as novas carteiras nesse caminho sem duplicar pagamentos pagos.
create or replace function public.grant_new_wallets_full_scholarship()
returns trigger
language plpgsql security definer set search_path = ''
as $
declare product_row public.billing_products%rowtype;
begin
  if new.status = 'paid' and new.payment_id is null
     and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    select * into product_row
    from public.billing_products
    where id = new.product_id;
    if not found then raise exception 'Produto da bolsa integral não encontrado.'; end if;

    if product_row.private_lesson_credits > 0 then
      insert into public.private_lesson_wallet_transactions(
        student_id, amount_delta, transaction_type, description, idempotency_key
      ) values (
        new.student_id, product_row.private_lesson_credits, 'purchase',
        'Bolsa integral (' || new.code_snapshot || '): ' || product_row.title,
        'scholarship-private-lesson:' || new.id::text
      ) on conflict (idempotency_key) do nothing;
    end if;

    if product_row.interactive_monitoring_credits > 0 then
      insert into public.interactive_monitoring_wallet_transactions(
        student_id, amount_delta, transaction_type, description, idempotency_key
      ) values (
        new.student_id, product_row.interactive_monitoring_credits, 'purchase',
        'Bolsa integral (' || new.code_snapshot || '): ' || product_row.title,
        'scholarship-interactive-monitoring:' || new.id::text
      ) on conflict (idempotency_key) do nothing;
    end if;
  end if;
  return new;
end;
$;

drop trigger if exists coupon_redemption_new_wallets on public.discount_coupon_redemptions;
create trigger coupon_redemption_new_wallets
after insert or update of status on public.discount_coupon_redemptions
for each row execute function public.grant_new_wallets_full_scholarship();

revoke all on function public.grant_new_wallets_full_scholarship() from public, anon, authenticated;

commit;
