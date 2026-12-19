begin;

-- Minhas Dúvidas: independent from the interactive session questions and credit wallets.
create table if not exists public.student_general_questions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete restrict,
  subject_id uuid not null references public.private_lesson_subjects(id) on delete restrict,
  subject_name text not null,
  student_name text not null,
  title text not null check(length(btrim(title)) between 3 and 140),
  question text not null check(length(btrim(question)) between 10 and 5000),
  status text not null default 'pending' check(status in ('pending','answered')),
  answer text check(answer is null or length(btrim(answer)) between 2 and 10000),
  answered_by uuid references public.profiles(id) on delete restrict,
  answered_by_name text,
  answered_at timestamptz,
  created_at timestamptz not null default now(),
  constraint student_general_questions_answer_state check(
    (status='pending' and answer is null and answered_by is null and answered_by_name is null and answered_at is null)
    or (status='answered' and answer is not null and answered_by is not null and answered_by_name is not null and answered_at is not null)
  )
);
create index if not exists student_general_questions_student_idx on public.student_general_questions(student_id,created_at desc);
create index if not exists student_general_questions_queue_idx on public.student_general_questions(subject_id,created_at) where status='pending';
create index if not exists student_general_questions_answered_idx on public.student_general_questions(answered_by,answered_at desc) where status='answered';

create or replace function public.can_monitor_general_question(discipline_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists (
    select 1 from public.interactive_monitor_profiles m
    join public.interactive_monitor_subjects a on a.monitor_id=m.profile_id
    join public.private_lesson_subjects d on d.id=a.subject_id
    where m.profile_id=auth.uid() and m.is_enabled and a.subject_id=discipline_id and d.is_active
  );
$$;
revoke all on function public.can_monitor_general_question(uuid) from public,anon;
grant execute on function public.can_monitor_general_question(uuid) to authenticated;

alter table public.student_general_questions enable row level security;
drop policy if exists student_general_questions_read on public.student_general_questions;
create policy student_general_questions_read on public.student_general_questions for select to authenticated
using (
  student_id=auth.uid() or public.is_admin()
  or (student_id<>auth.uid() and status='pending' and public.can_monitor_general_question(subject_id))
  or (answered_by=auth.uid() and exists(select 1 from public.interactive_monitor_profiles m where m.profile_id=auth.uid() and m.is_enabled))
);
revoke all on public.student_general_questions from anon,authenticated;
grant select on public.student_general_questions to authenticated;

create or replace function public.list_general_question_subjects()
returns table(id uuid,name text) language sql stable security definer set search_path='' as $$
  select d.id,d.name from public.private_lesson_subjects d
  where d.is_active
    and exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='student'::public.app_role)
    and exists(select 1 from public.interactive_monitor_subjects a
      join public.interactive_monitor_profiles m on m.profile_id=a.monitor_id and m.is_enabled
      where a.subject_id=d.id and m.profile_id<>auth.uid())
  order by d.display_order,d.name;
$$;
revoke all on function public.list_general_question_subjects() from public,anon;
grant execute on function public.list_general_question_subjects() to authenticated;

create or replace function public.submit_general_question(discipline_id uuid, question_title text, question_body text)
returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); student_display text; discipline_name text; result_id uuid;
begin
  select coalesce(nullif(btrim(p.full_name),''),'Aluno') into student_display
    from public.profiles p where p.id=actor and p.role='student'::public.app_role;
  if not found then raise exception 'Somente alunos podem enviar dúvidas.'; end if;
  if question_title is null or length(btrim(question_title)) not between 3 and 140
    or question_body is null or length(btrim(question_body)) not between 10 and 5000 then
    raise exception 'Preencha o título e a pergunta.';
  end if;
  select d.name into discipline_name from public.private_lesson_subjects d where d.id=discipline_id and d.is_active
    and exists(select 1 from public.interactive_monitor_subjects a
      join public.interactive_monitor_profiles m on m.profile_id=a.monitor_id and m.is_enabled
      where a.subject_id=d.id and m.profile_id<>actor);
  if not found then raise exception 'Disciplina sem monitor disponível.'; end if;
  insert into public.student_general_questions(student_id,subject_id,student_name,subject_name,title,question)
    values(actor,discipline_id,student_display,discipline_name,btrim(question_title),btrim(question_body))
    returning id into result_id;
  return result_id;
end; $$;
revoke all on function public.submit_general_question(uuid,text,text) from public,anon;
grant execute on function public.submit_general_question(uuid,text,text) to authenticated;

create or replace function public.answer_general_question(question_id uuid, answer_body text)
returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); monitor_display text; result_id uuid;
begin
  if actor is null or answer_body is null or length(btrim(answer_body)) not between 2 and 10000 then
    raise exception 'Preencha a resposta.';
  end if;
  select coalesce(nullif(btrim(p.full_name),''),'Monitor') into monitor_display
    from public.profiles p join public.interactive_monitor_profiles m on m.profile_id=p.id and m.is_enabled
    where p.id=actor;
  if not found then raise exception 'Acesso de monitor necessário.'; end if;
  -- Conditional update is atomic: two monitors cannot answer the same question twice.
  update public.student_general_questions q set status='answered',answer=btrim(answer_body),
    answered_by=actor,answered_by_name=monitor_display,answered_at=now()
  where q.id=question_id and q.status='pending' and q.student_id<>actor and public.can_monitor_general_question(q.subject_id)
  returning q.id into result_id;
  if not found then raise exception 'Dúvida já respondida ou fora das suas disciplinas.'; end if;
  return result_id;
end; $$;
revoke all on function public.answer_general_question(uuid,text) from public,anon;
grant execute on function public.answer_general_question(uuid,text) to authenticated;
commit;
