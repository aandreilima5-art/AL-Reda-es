begin;

create or replace function public.admin_adjust_monitoring_credits(
  target_student_id uuid,
  credits_delta integer,
  adjustment_reason text,
  request_key text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  balance bigint;
  previous public.monitoring_wallet_transactions%rowtype;
  result_id uuid;
  entry_key text;
  clean_reason text := btrim(coalesce(adjustment_reason, ''));
begin
  if actor is null or not public.is_admin() then
    raise exception 'Apenas administradores podem ajustar créditos de monitoria.';
  end if;
  if target_student_id is null or not exists (
    select 1 from public.profiles
    where id = target_student_id and role = 'student'::public.app_role
  ) then
    raise exception 'Aluno não encontrado.';
  end if;
  if credits_delta is null or credits_delta = 0 or credits_delta not between -500 and 500 then
    raise exception 'Informe uma quantidade inteira entre -500 e 500, diferente de zero.';
  end if;
  if length(clean_reason) not between 4 and 240 then
    raise exception 'Informe um motivo entre 4 e 240 caracteres.';
  end if;
  if request_key is null or length(btrim(request_key)) not between 8 and 128 then
    raise exception 'Chave de solicitação inválida.';
  end if;

  entry_key := 'admin-monitoring-adjust:' || btrim(request_key);
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(entry_key, 41));
  -- Same per-student lock used by booking and the administrative booking limit.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(target_student_id::text, 3));

  select * into previous from public.monitoring_wallet_transactions
    where idempotency_key = entry_key;
  if found then
    if previous.student_id <> target_student_id
      or previous.amount_delta <> credits_delta
      or previous.description <> clean_reason
      or previous.transaction_type <> 'adjustment'
    then raise exception 'Chave de solicitação já utilizada para outro ajuste.';
    end if;
    return previous.id;
  end if;

  select coalesce(sum(amount_delta), 0) into balance
  from public.monitoring_wallet_transactions
  where student_id = target_student_id;
  if balance + credits_delta < 0 then
    raise exception 'O ajuste não pode deixar o saldo de monitoria negativo.';
  end if;

  insert into public.monitoring_wallet_transactions(
    student_id, amount_delta, transaction_type, description, idempotency_key, created_by
  ) values (
    target_student_id, credits_delta, 'adjustment', clean_reason, entry_key, actor
  ) returning id into result_id;
  return result_id;
end;
$$;

revoke all on function public.admin_adjust_monitoring_credits(uuid, integer, text, text) from public, anon;
grant execute on function public.admin_adjust_monitoring_credits(uuid, integer, text, text) to authenticated;

notify pgrst, 'reload schema';
commit;
