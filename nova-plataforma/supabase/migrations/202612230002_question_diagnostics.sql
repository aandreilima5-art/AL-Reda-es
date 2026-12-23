begin;
-- Collective diagnosis uses the first objective response from each actual student.
-- Individual guidance uses the most recent objective response, not empty answers.
create table public.qb_diagnostic_settings (
 singleton boolean primary key default true check(singleton),
 min_students int not null default 10 check(min_students between 2 and 100000),
 min_errors int not null default 5 check(min_errors between 1 and 100000),
 max_accuracy int not null default 60 check(max_accuracy between 0 and 99),
 updated_at timestamptz not null default now()
);
insert into public.qb_diagnostic_settings(singleton) values(true);
alter table public.qb_diagnostic_settings enable row level security;
revoke all on public.qb_diagnostic_settings from public,anon,authenticated;
create index qb_attempts_diagnostic_first on public.qb_attempts(question_id,user_id,id) where outcome in ('correct','wrong');

insert into public.notification_preferences(notification_type,label,description,email_enabled,in_app_enabled) values
 ('qb_collective_difficulty','Banco de questões · alerta coletivo','Questão que ultrapassou os critérios coletivos de dificuldade.',false,true),
 ('qb_individual_difficulty','Banco de questões · alerta individual','Questão errada pelo mentorado, com orientação de revisão.',false,true)
on conflict(notification_type) do nothing;

-- Private helper: never exposes individual identities to the collective RPC.
create function public.qb_first_objective(p_question uuid default null)
returns table(question_id uuid,user_id uuid,outcome text)
language sql stable security definer set search_path='' as $$
 select distinct on(a.question_id,a.user_id) a.question_id,a.user_id,a.outcome
 from public.qb_attempts a join public.profiles p on p.id=a.user_id and p.role='student'
 where a.outcome in ('correct','wrong') and (p_question is null or a.question_id=p_question)
 order by a.question_id,a.user_id,a.id;
$$;
create function public.qb_diagnostic_kind(n bigint,e bigint,c bigint,s public.qb_diagnostic_settings)
returns text language sql immutable set search_path='' as $$
 select case when n=0 then 'unanswered'
 when e=0 then case when n<s.min_students then 'insufficient' else 'good' end
 when n>=s.min_students and e>=s.min_errors and c::numeric*100<=s.max_accuracy::numeric*n then 'collective'
 when n<s.min_students then 'insufficient' else 'individual' end;
$$;
create function public.qb_diagnostic_rows(p_question uuid default null)
returns table(question_id uuid,subject_id uuid,subject text,topic text,subtopic text,stem text,difficulty text,students bigint,correct bigint,wrong bigint,accuracy numeric,direction text)
language sql stable security definer set search_path='' as $$
 with counts as (
   select a.question_id,count(*) n,count(*) filter(where a.outcome='correct') c,count(*) filter(where a.outcome='wrong') e
   from public.qb_first_objective(p_question) a group by a.question_id
 )
 select q.id,q.subject_id,sub.name,t.name,t.subtopic,q.stem,q.difficulty,
 coalesce(a.n,0),coalesce(a.c,0),coalesce(a.e,0),round(100.0*a.c/nullif(a.n,0),1),
 public.qb_diagnostic_kind(coalesce(a.n,0),coalesce(a.e,0),coalesce(a.c,0),cfg)
 from public.qb_questions q join public.private_lesson_subjects sub on sub.id=q.subject_id
 left join public.qb_topics t on t.id=q.topic_id left join counts a on a.question_id=q.id
 cross join public.qb_diagnostic_settings cfg
 where q.status='published' and q.kind in ('multiple','true_false') and not q.annulled and (p_question is null or q.id=p_question);
$$;

create function public.qb_diagnostic_config() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not public.qb_staff() then raise exception 'Acesso negado.'; end if;
 return (select to_jsonb(s)-'singleton'-'updated_at' from public.qb_diagnostic_settings s where singleton);
end; $$;

-- Collective alerts are deduplicated per question and recipient. Notifications
-- never include another student's name or response. A direct link shows current stats.
create function public.qb_notify_collective(p_question uuid) returns void
language plpgsql security definer set search_path='' as $$
declare d record; actor record;
begin
 select * into d from public.qb_diagnostic_rows(p_question);
 if not found or d.direction<>'collective' then return; end if;
 for actor in
   select p.id,p.role from public.profiles p where p.role='admin' or p.id in (
    select m.monitor_id from public.interactive_monitor_subjects m join public.interactive_monitor_profiles a on a.profile_id=m.monitor_id and a.is_enabled where m.subject_id=d.subject_id
    union
    select t.teacher_id from public.private_lesson_teacher_subjects t join public.private_teacher_profiles a on a.profile_id=t.teacher_id and a.is_enabled where t.subject_id=d.subject_id and t.is_active
    union
    select e.mentor_id from public.mentorship_enrollments e join public.mentor_profiles m on m.profile_id=e.mentor_id and m.is_enabled
    join public.qb_first_objective(p_question) a on a.user_id=e.student_id where e.status='active' and a.outcome='wrong'
   )
 loop
   perform public.enqueue_notification(actor.id,'qb:collective:'||p_question,'qb_collective_difficulty',
   'Reforço coletivo · '||d.subject,
   coalesce(nullif(d.topic,''),'Assunto da questão')||': '||d.wrong||' erros em '||d.students||' primeiras respostas ('||d.accuracy||'% de acertos). Confira a questão e avalie uma revisão coletiva.',
   case when actor.role='admin' then '/admin/questoes' else '/profissional/questoes' end||'?tab=diagnosticos&question='||p_question,null);
 end loop;
end; $$;

create function public.qb_save_diagnostic_config(p_students int,p_errors int,p_accuracy int) returns void
language plpgsql security definer set search_path='' as $$
declare q record;
begin
 if not public.is_admin() then raise exception 'Somente a administração pode alterar os critérios.'; end if;
 if p_students is null or p_errors is null or p_accuracy is null or p_students not between 2 and 100000 or p_errors not between 1 and 100000 or p_accuracy not between 0 and 99 then
  raise exception 'Confira os três critérios.';
 end if;
 perform pg_advisory_xact_lock(7301,2);
 update public.qb_diagnostic_settings set min_students=p_students,min_errors=p_errors,max_accuracy=p_accuracy,updated_at=now() where singleton;
 -- Reevaluate existing questions under the new policy. Event keys prevent duplicates.
 for q in select question_id from public.qb_diagnostic_rows() where direction='collective' loop perform public.qb_notify_collective(q.question_id); end loop;
end; $$;

create function public.qb_question_diagnostics(p_mode text default 'all',p_search text default '',p_offset int default 0,p_question uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not public.qb_staff() then raise exception 'Acesso restrito aos profissionais.'; end if;
 return coalesce((select jsonb_agg(to_jsonb(x) order by x.priority,x.wrong desc,x.question_id) from (
   select d.*,case d.direction when 'collective' then 0 when 'individual' then 1 when 'insufficient' then 2 when 'good' then 3 else 4 end priority
   from public.qb_diagnostic_rows(p_question) d
   where (p_mode='all' or d.direction=p_mode)
   and (coalesce(p_search,'')='' or concat_ws(' ',d.subject,d.topic,d.subtopic,d.stem) ilike '%'||left(p_search,140)||'%')
   order by priority,d.wrong desc,d.question_id limit 31 offset greatest(0,least(100000,coalesce(p_offset,0)))
 )x),'[]'::jsonb);
end; $$;

-- Only scoped professionals can see the learner's current unresolved errors.
create function public.qb_student_guidance(p_student uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.qb_staff() or p_student is null or not public.qb_can_follow(p_student) then raise exception 'Acesso negado.'; end if;
 return coalesce((select jsonb_agg(to_jsonb(x) order by x.priority,x.subject,x.topic,x.question_id) from (
  with latest as (select distinct on(a.question_id) a.question_id,a.outcome from public.qb_attempts a
   where a.user_id=p_student and a.outcome in ('correct','wrong') order by a.question_id,a.id desc)
  select d.*,case when d.direction='collective' then 0 else 1 end priority
  from latest a join lateral public.qb_diagnostic_rows(a.question_id) d on true where a.outcome='wrong'
  order by priority,d.subject,d.topic,d.question_id limit 100
 )x),'[]'::jsonb);
end; $$;

-- Administrative roster is limited to current errors on a selected question.
create function public.qb_error_students(p_question uuid,p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.is_admin() then raise exception 'Acesso negado.'; end if;
 return coalesce((select jsonb_agg(to_jsonb(x) order by x.name,x.id) from (
  select p.id,p.full_name name from (
   select distinct on(a.user_id) a.user_id,a.outcome from public.qb_attempts a where a.question_id=p_question and a.outcome in ('correct','wrong') order by a.user_id,a.id desc
  )a join public.profiles p on p.id=a.user_id and p.role='student' where a.outcome='wrong' order by p.full_name,p.id limit 51 offset greatest(0,coalesce(p_offset,0))
 )x),'[]'::jsonb);
end; $$;

create function public.qb_diagnose_attempt() returns trigger
language plpgsql security definer set search_path='' as $$
declare d record; recipient record; v_student text; v_date date;
begin
 if new.outcome not in ('correct','wrong') then return new; end if;
 select full_name into v_student from public.profiles where id=new.user_id and role='student';
 if not found then return new; end if;
 -- A single short transactional lock prevents lock-order deadlocks when two
 -- simulados finalize questions in different orders.
 perform pg_advisory_xact_lock(7301,2);
 select * into d from public.qb_diagnostic_rows(new.question_id);
 if not found then return new; end if;
 if d.direction='collective' then
  perform public.qb_notify_collective(new.question_id);
 elsif new.outcome='wrong' then
  v_date:=(now() at time zone 'America/Recife')::date;
  -- One notice per student and subject/day, not one per answer. Mentor assignment
  -- is checked at the instant of notification and again when the profile opens.
  for recipient in
   with assigned as (
    select distinct e.mentor_id id from public.mentorship_enrollments e join public.mentor_profiles m
     on m.profile_id=e.mentor_id and m.is_enabled where e.student_id=new.user_id and e.status='active'
   )
   select id from assigned
   union
   select p.id from public.profiles p where p.role='admin' and not exists(select 1 from assigned)
  loop
   perform public.enqueue_notification(recipient.id,'qb:individual:'||new.user_id||':'||d.subject_id||':'||v_date,
    'qb_individual_difficulty','Revisão individual · '||d.subject,
    coalesce(v_student,'Seu mentorado')||' errou uma questão em '||coalesce(nullif(d.topic,''),d.subject)||'. Abra o prontuário para ver as dificuldades ainda pendentes.',
    '/profissional/aluno/'||new.user_id||'?tab=questoes',null);
  end loop;
 end if;
 return new;
end; $$;
create trigger qb_attempt_diagnostic after insert on public.qb_attempts for each row execute function public.qb_diagnose_attempt();

revoke all on function public.qb_first_objective(uuid),public.qb_diagnostic_kind(bigint,bigint,bigint,public.qb_diagnostic_settings),public.qb_diagnostic_rows(uuid),public.qb_notify_collective(uuid),public.qb_diagnose_attempt(),public.qb_diagnostic_config(),public.qb_save_diagnostic_config(int,int,int),public.qb_question_diagnostics(text,text,int,uuid),public.qb_student_guidance(uuid),public.qb_error_students(uuid,int) from public,anon,authenticated;
grant execute on function public.qb_diagnostic_config(),public.qb_save_diagnostic_config(int,int,int),public.qb_question_diagnostics(text,text,int,uuid),public.qb_student_guidance(uuid),public.qb_error_students(uuid,int) to authenticated;
commit;
