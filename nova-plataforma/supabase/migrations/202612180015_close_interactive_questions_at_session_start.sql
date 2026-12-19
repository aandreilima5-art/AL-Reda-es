begin;

-- Perguntas antecipadas só podem ser enviadas antes do início da sessão.
-- A resposta do monitor continua permitida durante e depois do encontro.
create or replace function public.submit_interactive_monitoring_question(
  target_session_id uuid,
  question_text text
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  session_row public.interactive_monitoring_sessions%rowtype;
  current_balance bigint;
  created_question_id uuid;
  debit_id uuid;
begin
  if actor is null then
    raise exception 'Entre na plataforma para enviar uma pergunta.';
  end if;

  if not exists (
    select 1 from public.profiles p
    where p.id = actor and p.role = 'student'::public.app_role
  ) then
    raise exception 'Apenas alunos podem enviar perguntas.';
  end if;

  if question_text is null
     or length(btrim(question_text)) < 5
     or length(question_text) > 2000 then
    raise exception 'A pergunta deve ter entre 5 e 2.000 caracteres.';
  end if;

  select * into session_row
  from public.interactive_monitoring_sessions
  where id = target_session_id
  for share;

  if not found
     or session_row.status <> 'scheduled'
     or session_row.starts_at <= now() then
    raise exception 'O prazo para enviar perguntas desta sessão foi encerrado.';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(actor::text, 8712)
  );

  select coalesce(sum(amount_delta), 0) into current_balance
  from public.interactive_monitoring_wallet_transactions
  where student_id = actor;

  if current_balance < 1 then
    raise exception 'Você não possui créditos de monitoria interativa disponíveis.';
  end if;

  insert into public.interactive_monitoring_wallet_transactions (
    student_id, amount_delta, transaction_type, description, idempotency_key
  ) values (
    actor, -1, 'debit',
    'Pergunta enviada para a sessão: ' || session_row.title,
    'interactive-question:' || gen_random_uuid()::text
  ) returning id into debit_id;

  insert into public.interactive_monitoring_questions (
    session_id, student_id, question, wallet_transaction_id
  ) values (
    target_session_id, actor, btrim(question_text), debit_id
  ) returning id into created_question_id;

  return created_question_id;
end;
$$;

revoke all on function public.submit_interactive_monitoring_question(uuid,text)
  from public, anon;
grant execute on function public.submit_interactive_monitoring_question(uuid,text)
  to authenticated;

commit;
