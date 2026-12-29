alter table public.simulado_exams add column if not exists source_key text,
 add column if not exists original_start integer not null default 1;
create unique index if not exists simulado_exams_source_key_unique on public.simulado_exams(source_key);
-- The existing table is the single catalog used by the monitor and automatic correction.
-- Only the trusted backend may register a complete, explicit source.
create or replace function public.simulado_sync_from_qb(p_prefix text,p_title text,p_first integer,p_last integer,p_language text,p_annulled integer[])
returns uuid language plpgsql security invoker set search_path='' as $$
declare result_id uuid; rows jsonb; matches integer; source_key_value text;
begin
 if p_prefix !~ '^[A-Z0-9-]{3,100}$' or length(btrim(p_title)) not between 1 and 180
   or p_first<1 or p_last<p_first or p_last-p_first>=300 or p_last>1000
   or p_language not in ('common','en','es') or p_annulled is null
   or exists(select 1 from unnest(p_annulled) n where n is null or n<p_first or n>p_last)
 then raise exception 'Dados da prova inválidos.'; end if;
 source_key_value:=p_prefix||':'||p_language;
 -- Parse the original ID, not the order of upload. A language variant replaces only its own foreign-language items.
 with candidates as (
 select q.id,s.name discipline,coalesce(nullif(t.name,''),nullif(q.topic_suggestion,''),'Não classificado') topic,
 coalesce(t.subtopic,q.subtopic_suggestion,'') subtopic,
 substr('ABCDE',q.correct_index+1,1) answer,
 (substring(split_part(q.source_reference,' · ',2) from '-([0-9]+)(?:-EN|-ES)?$'))::integer n
 from public.qb_questions q join public.private_lesson_subjects s on s.id=q.subject_id
 left join public.qb_topics t on t.id=q.topic_id
 where q.status='published' and not q.annulled and q.kind='multiple' and q.correct_index between 0 and 4
 and split_part(q.source_reference,' · ',2) ~ ('^'||p_prefix||'-[0-9]+(-EN|-ES)?$')
 and (case p_language when 'en' then lower(s.name) <> 'espanhol' when 'es' then lower(s.name) <> 'inglês' else lower(s.name) not in ('inglês','espanhol') end)
 ), numbers as (
 select n, count(*) m, min(discipline) discipline,min(topic) topic,min(subtopic) subtopic,min(answer) answer
 from candidates where n between p_first and p_last group by n
 ), assembled as (
 select g.n,coalesce(c.m,0) m,
 case when g.n=any(p_annulled) then 'X' else c.answer end answer,
 case when g.n=any(p_annulled) then 'Questão anulada' else c.discipline end discipline,
 case when g.n=any(p_annulled) then 'Anulada no gabarito oficial' else c.topic end topic,
 case when g.n=any(p_annulled) then '' else c.subtopic end subtopic
 from generate_series(p_first,p_last) g(n) left join numbers c using(n)
 )
 select count(*) filter(where (answer='X' and m=0) or (answer in ('A','B','C','D','E') and m=1))::int,
 jsonb_agg(jsonb_build_object('number',n-p_first+1,'original_number',n,'discipline',discipline,'topic',topic,'subtopic',subtopic,'answer',answer) order by n)
 into matches,rows from assembled;
 if matches<>p_last-p_first+1 then raise exception 'A prova ainda não está completa: % de % posições conferidas. Verifique questões ausentes, duplicadas, suspensas e anuladas.',matches,p_last-p_first+1; end if;
 insert into public.simulado_exams(title,question_count,alternatives,questions,published,source_key,original_start)
 values(p_title,p_last-p_first+1,'ABCDE',rows,true,source_key_value,p_first)
 on conflict(source_key) do nothing returning id into result_id;
 if result_id is null then
 select id into result_id from public.simulado_exams where source_key=source_key_value and questions=rows and question_count=p_last-p_first+1;
 if result_id is null then raise exception 'A versão já cadastrada tem gabarito/classificação diferente. Revise antes de alterar o histórico.'; end if;
 end if;
 return result_id;
end; $$;
revoke all on function public.simulado_sync_from_qb(text,text,integer,integer,text,integer[]) from public,anon,authenticated;
grant execute on function public.simulado_sync_from_qb(text,text,integer,integer,text,integer[]) to service_role;
create table if not exists public.simulado_auto_submissions (
 id uuid primary key default gen_random_uuid(),
 student_id uuid not null references public.profiles(id) on delete cascade,
 exam_id uuid not null references public.simulado_exams(id),
 exam_title text not null,
 question_count integer not null,
 correct_count integer not null,
 wrong_count integer not null,
 blank_count integer not null,
 annulled_count integer not null,
 groups jsonb not null,
 answers jsonb not null,
 detail jsonb not null,
 created_at timestamptz not null default now()
);
alter table public.simulado_auto_submissions enable row level security;
revoke all on public.simulado_auto_submissions from anon,authenticated;
grant select on public.simulado_auto_submissions to authenticated;
grant all on public.simulado_auto_submissions to service_role;
create policy simulado_auto_read on public.simulado_auto_submissions for select to authenticated using (student_id=(select auth.uid()) or (select public.can_manage_simulado_exams()));
create index if not exists simulado_auto_student_date on public.simulado_auto_submissions(student_id,created_at desc);
create table if not exists public.simulado_ai_usage (
 student_id uuid not null references public.profiles(id) on delete cascade,
 usage_day date not null,
 attempts integer not null default 0,
 primary key(student_id,usage_day)
);
alter table public.simulado_ai_usage enable row level security;
revoke all on public.simulado_ai_usage from anon,authenticated;
grant all on public.simulado_ai_usage to service_role;
create or replace function public.simulado_reserve_ai(p_student uuid)
returns boolean language plpgsql security invoker set search_path='' as $$
declare n integer;
begin
 insert into public.simulado_ai_usage(student_id,usage_day,attempts) values(p_student,(now() at time zone 'America/Recife')::date,1)
 on conflict(student_id,usage_day) do update set attempts=public.simulado_ai_usage.attempts+1 where public.simulado_ai_usage.attempts<5 returning attempts into n;
 return n is not null;
end; $$;
revoke all on function public.simulado_reserve_ai(uuid) from public,anon,authenticated;
grant execute on function public.simulado_reserve_ai(uuid) to service_role;
