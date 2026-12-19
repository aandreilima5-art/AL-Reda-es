-- Allow administrators to grant or remove mentorship credits manually.
-- Uses the same per-student advisory lock as mentorship bookings and debits.
begin;

create or replace function public.admin_adjust_mentorship_credits(
  target_student_id uuid,
  credits_delta integer,
  adjustment_reason text,
  request_key text
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  result_id uuid;
  current_balance bigint;
begin
  if actor is null or not public.is_admin() then
    raise exception 'Apenas administradores podem ajustar créditos.';
  end if;

  if target_student_id is null or credits_delta is null
     or credits_delta = 0 or abs(credits_delta) > 500 then
    raise exception 'Quantidade de créditos inválida.';
  end if;

  if length(btrim(coalesce(adjustment_reason, ''))) < 4
     or length(adjustment_reason) > 240 then
    raise exception 'Informe um motivo entre 4 e 240 caracteres.';
  end if;

  if request_key is null or length(request_key) < 8 then
    raise exception 'Chave de solicitação inválida.';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(target_student_id::text, 8702)
  );

  select id into result_id
  from public.mentorship_credit_transactions
  where idempotency_key = request_key;

  if result_id is not null then
    return result_id;
  end if;

  select coalesce(sum(amount_delta), 0) into current_balance
  from public.mentorship_credit_transactions
  where student_id = target_student_id;

  if current_balance + credits_delta < 0 then
    raise exception 'O ajuste deixaria o saldo de mentoria negativo.';
  end if;

  insert into public.mentorship_credit_transactions (
    student_id, transaction_type, amount_delta, description,
    idempotency_key, created_by
  ) values (
    target_student_id, 'adjustment', credits_delta, btrim(adjustment_reason),
    request_key, actor
  ) returning id into result_id;

  return result_id;
end;
$$;

revoke all on function public.admin_adjust_mentorship_credits(uuid, integer, text, text) from public, anon;
grant execute on function public.admin_adjust_mentorship_credits(uuid, integer, text, text) to authenticated;

commit;
