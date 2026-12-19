begin;

create table if not exists public.interactive_monitoring_sessions (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 3 and 140),
  description text,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'scheduled' check (status in ('scheduled','completed','cancelled')),
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint interactive_monitoring_session_time_check check (ends_at > starts_at)
);

create table if not exists public.interactive_monitoring_questions (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.interactive_monitoring_sessions(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete restrict,
  question text not null check (length(btrim(question)) between 5 and 2000),
  status text not null default 'pending' check (status in ('pending','answered')),
  answer text,
  answered_at timestamptz,
  wallet_transaction_id uuid references public.interactive_monitoring_wallet_transactions(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint interactive_monitoring_answer_state_check check (
    (status = 'pending' and answer is null and answered_at is null)
    or (status = 'answered' and answer is not null and answered_at is not null)
  )
);

create index if not exists interactive_monitoring_sessions_schedule_idx
  on public.interactive_monitoring_sessions(status, starts_at);
create index if not exists interactive_monitoring_sessions_monitor_idx
  on public.interactive_monitoring_sessions(created_by, starts_at desc);
create index if not exists interactive_monitoring_questions_session_idx
  on public.interactive_monitoring_questions(session_id, created_at);
create index if not exists interactive_monitoring_questions_student_idx
  on public.interactive_monitoring_questions(student_id, created_at desc);

alter table public.interactive_monitoring_sessions enable row level security;
alter table public.interactive_monitoring_questions enable row level security;

drop policy if exists interactive_sessions_read on public.interactive_monitoring_sessions;
create policy interactive_sessions_read on public.interactive_monitoring_sessions
for select to authenticated using (
  status = 'scheduled'
  or created_by = (select auth.uid())
  or public.is_admin()
);

drop policy if exists interactive_sessions_insert_monitor on public.interactive_monitoring_sessions;
create policy interactive_sessions_insert_monitor on public.interactive_monitoring_sessions
for insert to authenticated with check (
  created_by = (select auth.uid())
  and exists (
    select 1 from public.corrector_profiles cp
    where cp.profile_id = (select auth.uid()) and cp.is_enabled = true
  )
);

drop policy if exists interactive_sessions_update_monitor on public.interactive_monitoring_sessions;
create policy interactive_sessions_update_monitor on public.interactive_monitoring_sessions
for update to authenticated using (
  created_by = (select auth.uid()) or public.is_admin()
) with check (
  created_by = (select auth.uid()) or public.is_admin()
);

drop policy if exists interactive_questions_read on public.interactive_monitoring_questions;
create policy interactive_questions_read on public.interactive_monitoring_questions
for select to authenticated using (
  student_id = (select auth.uid())
  or exists (
    select 1 from public.interactive_monitoring_sessions s
    where s.id = session_id and s.created_by = (select auth.uid())
  )
  or public.is_admin()
);

drop policy if exists interactive_questions_update_monitor on public.interactive_monitoring_questions;
create policy interactive_questions_update_monitor on public.interactive_monitoring_questions
for update to authenticated using (
  exists (
    select 1 from public.interactive_monitoring_sessions s
    where s.id = session_id and (s.created_by = (select auth.uid()) or public.is_admin())
  )
) with check (
  exists (
    select 1 from public.interactive_monitoring_sessions s
    where s.id = session_id and (s.created_by = (select auth.uid()) or public.is_admin())
  )
);

grant select on public.interactive_monitoring_sessions, public.interactive_monitoring_questions to authenticated;
grant insert, update on public.interactive_monitoring_sessions to authenticated;
revoke update on public.interactive_monitoring_questions from authenticated;\ngrant update (answer, status, answered_at, updated_at) on public.interactive_monitoring_questions to authenticated;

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
  if actor is null then raise exception 'Entre na plataforma para enviar uma pergunta.'; end if;
  if not exists (select 1 from public.profiles p where p.id = actor and p.role = 'student'::public.app_role) then
    raise exception 'Apenas alunos podem enviar perguntas.';
  end if;
  if question_text is null or length(btrim(question_text)) < 5 or length(question_text) > 2000 then
    raise exception 'A pergunta deve ter entre 5 e 2.000 caracteres.';
  end if;

  select * into session_row
  from public.interactive_monitoring_sessions
  where id = target_session_id
  for share;
  if not found or session_row.status <> 'scheduled' or session_row.ends_at <= now() then
    raise exception 'Esta sessão não está recebendo perguntas.';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(actor::text, 8812)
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
    'interactive-question-session:' || target_session_id::text || ':' || gen_random_uuid()::text
  ) returning id into debit_id;

  insert into public.interactive_monitoring_questions (
    session_id, student_id, question, wallet_transaction_id
  ) values (
    target_session_id, actor, btrim(question_text), debit_id
  ) returning id into created_question_id;

  return created_question_id;
end;
$$;

revoke all on function public.submit_interactive_monitoring_question(uuid,text) from public, anon;
grant execute on function public.submit_interactive_monitoring_question(uuid,text) to authenticated;

commit;
