begin;

-- Keep existing question/topic IDs. Each subject has a parent row with an empty
-- subtopic, and optionally any number of child classifications.
insert into public.qb_topics(subject_id,name,subtopic)
select distinct on (subject_id,lower(btrim(name))) subject_id,btrim(name),''
from public.qb_topics
where btrim(subtopic)<>''
order by subject_id,lower(btrim(name)),created_at,id
on conflict do nothing;

-- Always resolve scope from the authenticated actor, not from client input.
create or replace function public.qb_monitor_subject_scope() returns uuid[]
language sql stable security definer set search_path='' as $$
 select coalesce(array_agg(d.id order by d.name),array[]::uuid[])
 from public.private_lesson_subjects d where d.is_active and exists(
  select 1 from public.interactive_monitor_subjects ms
  join public.interactive_monitor_profiles mp on mp.profile_id=ms.monitor_id and mp.is_enabled
  where ms.monitor_id=auth.uid() and ms.subject_id=d.id
 );
$$;
revoke all on function public.qb_monitor_subject_scope() from public,anon,authenticated;

create or replace function public.qb_can_add_topic(p_subject uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce(public.qb_staff(),false) and (
  public.is_admin() or not exists(select 1 from public.interactive_monitor_profiles m where m.profile_id=auth.uid() and m.is_enabled)
  or p_subject=any(public.qb_monitor_subject_scope())
 );
$$;
revoke all on function public.qb_can_add_topic(uuid) from public,anon,authenticated;

create or replace function public.qb_catalog() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.qb_access() then raise exception 'Acesso exclusivo de alunos e profissionais.'; end if;
 return jsonb_build_object(
 'subjects',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'monitoring_area',s.monitoring_area) order by s.name) from public.private_lesson_subjects s where s.is_active),'[]'::jsonb),
 'topics',coalesce((select jsonb_agg(to_jsonb(t) order by t.name,t.subtopic) from public.qb_topics t join public.private_lesson_subjects s on s.id=t.subject_id where s.is_active),'[]'::jsonb),
 'staff',public.qb_staff(),'admin',public.is_admin(),
 'topic_write_subject_ids',coalesce((select jsonb_agg(s.id) from public.private_lesson_subjects s where s.is_active and public.qb_can_add_topic(s.id)),'[]'::jsonb));
end; $$;

create or replace function public.qb_add_topic(p_subject uuid,p_name text,p_subtopic text default '') returns uuid
language plpgsql security definer set search_path='' as $$
declare result uuid; v_name text:=btrim(coalesce(p_name,'')); v_sub text:=btrim(coalesce(p_subtopic,'')); canonical text;
begin
 if not public.qb_can_add_topic(p_subject) then raise exception 'Você não pode cadastrar assuntos nesta disciplina.'; end if;
 if not exists(select 1 from public.private_lesson_subjects where id=p_subject and is_active)
    or length(v_name) not between 1 and 140 or length(v_sub)>140 then raise exception 'Confira a disciplina, o assunto e o subassunto.'; end if;
 perform pg_advisory_xact_lock(hashtext(p_subject::text),hashtext(lower(v_name)));
 insert into public.qb_topics(subject_id,name,subtopic) values(p_subject,v_name,'') on conflict do nothing;
 select id,name into result,canonical from public.qb_topics
 where subject_id=p_subject and lower(btrim(name))=lower(v_name) and btrim(subtopic)='';
 if v_sub='' then return result; end if;
 insert into public.qb_topics(subject_id,name,subtopic) values(p_subject,canonical,v_sub) on conflict do nothing;
 select id into result from public.qb_topics where subject_id=p_subject and lower(btrim(name))=lower(v_name) and lower(btrim(subtopic))=lower(v_sub);
 return result;
end; $$;

-- The old professional alert endpoint must also honor the subject scope; a
-- direct question UUID or a URL filter cannot bypass the new monitor panel.
create or replace function public.qb_question_diagnostics(p_mode text default 'all',p_search text default '',p_offset int default 0,p_question uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare subject_scope uuid[]; scoped boolean;
begin
 if not public.qb_staff() then raise exception 'Acesso restrito aos profissionais.'; end if;
 scoped:=not public.is_admin() and exists(select 1 from public.interactive_monitor_profiles m where m.profile_id=auth.uid() and m.is_enabled);
 if scoped then subject_scope:=public.qb_monitor_subject_scope(); end if;
 return coalesce((select jsonb_agg(to_jsonb(x) order by x.priority,x.wrong desc,x.question_id) from (
   select d.*,case d.direction when 'collective' then 0 when 'individual' then 1 when 'insufficient' then 2 when 'good' then 3 else 4 end priority
   from public.qb_diagnostic_rows(p_question) d
   where (not scoped or d.subject_id=any(subject_scope))
   and (p_mode='all' or d.direction=p_mode)
   and (coalesce(p_search,'')='' or concat_ws(' ',d.subject,d.topic,d.subtopic,d.stem) ilike '%'||left(p_search,140)||'%')
   order by priority,d.wrong desc,d.question_id limit 31 offset greatest(0,least(100000,coalesce(p_offset,0)))
 )x),'[]'::jsonb);
end; $$;

-- Aggregates only, without student identities or answer keys. The bank uses
-- first objective responses (same basis as existing collective diagnostics).
-- The timeframe applies only to doubts, not to cumulative bank performance.
create or replace function public.qb_monitor_intelligence(p_subject uuid default null,p_days int default 90) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare allowed uuid[]; selected uuid[]; result jsonb;
begin
 if auth.uid() is null or not exists(select 1 from public.interactive_monitor_profiles m where m.profile_id=auth.uid() and m.is_enabled) then
  raise exception 'Acesso exclusivo de monitores habilitados.';
 end if;
 if p_days is null or p_days not in (30,90,180,365) then raise exception 'Período inválido.'; end if;
 allowed:=public.qb_monitor_subject_scope();
 if p_subject is not null and not (p_subject=any(allowed)) then raise exception 'Disciplina não autorizada.'; end if;
 selected:=case when p_subject is null then allowed else array[p_subject] end;
 with first_responses as (
  select distinct on(a.question_id,a.user_id) a.question_id,a.user_id,a.outcome
  from public.qb_attempts a join public.qb_questions q on q.id=a.question_id
  join public.profiles p on p.id=a.user_id and p.role='student'
  where q.subject_id=any(selected) and q.status='published' and not q.annulled
    and q.kind in ('multiple','true_false') and a.outcome in ('correct','wrong')
  order by a.question_id,a.user_id,a.id
 ), question_counts as (
  select question_id,count(*) n,count(*) filter(where outcome='correct') c,count(*) filter(where outcome='wrong') e
  from first_responses group by question_id
 ), grouped as (
  select s.id subject_id,s.name subject,t.name topic,nullif(t.subtopic,'') subtopic,q.difficulty,
   count(*) attempted,count(*) filter(where a.outcome='correct') correct,count(*) filter(where a.outcome='wrong') wrong,
   count(distinct a.user_id) students
  from first_responses a join public.qb_questions q on q.id=a.question_id
  join public.private_lesson_subjects s on s.id=q.subject_id left join public.qb_topics t on t.id=q.topic_id
  group by s.id,s.name,t.name,nullif(t.subtopic,''),q.difficulty
 ), alerts as (
  select q.id question_id,s.name subject,t.name topic,nullif(t.subtopic,'') subtopic,a.n students,a.c correct,a.e wrong,
   round(a.c*100.0/nullif(a.n,0),1) accuracy
  from question_counts a join public.qb_questions q on q.id=a.question_id
  join public.private_lesson_subjects s on s.id=q.subject_id left join public.qb_topics t on t.id=q.topic_id
  cross join public.qb_diagnostic_settings cfg
  where public.qb_diagnostic_kind(a.n,a.e,a.c,cfg)='collective'
 ), normalized as (
  select q.subject_id,q.subject_name,q.title,q.status,q.student_id,
    coalesce(nullif(btrim(regexp_replace(translate(lower(btrim(q.title)),
      'áàâãäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc'),'[^[:alnum:]]+',' ','g')),''),lower(btrim(q.title))) topic_key
  from public.student_general_questions q where q.subject_id=any(selected) and q.created_at>=now()-make_interval(days=>p_days)
 ), doubts as (
  select n.subject_id,min(n.subject_name) subject,min(n.title) topic,n.topic_key,count(*) question_count,
    count(*) filter(where n.status='pending') pending_count,count(distinct n.student_id) student_count
  from normalized n group by n.subject_id,n.topic_key
 )
 select jsonb_build_object(
  'subjects',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'monitoring_area',s.monitoring_area) order by s.name) from public.private_lesson_subjects s where s.id=any(allowed)),'[]'::jsonb),
  'totals',jsonb_build_object('attempted',(select count(*) from first_responses),'correct',(select count(*) from first_responses where outcome='correct'),'wrong',(select count(*) from first_responses where outcome='wrong'),'students',(select count(distinct user_id) from first_responses),'doubts',(select count(*) from normalized),'collective_alerts',(select count(*) from alerts)),
  'groups',coalesce((select jsonb_agg(to_jsonb(g) order by g.wrong desc,g.subject,g.topic,g.subtopic,g.difficulty) from (select * from grouped order by wrong desc,subject,topic,subtopic,difficulty limit 100)g),'[]'::jsonb),
  'alerts',coalesce((select jsonb_agg(to_jsonb(a) order by a.wrong desc,a.question_id) from (select * from alerts order by wrong desc,question_id limit 12)a),'[]'::jsonb),
  'doubts',coalesce((select jsonb_agg(to_jsonb(d) order by d.question_count desc,d.subject,d.topic) from (select * from doubts order by question_count desc,subject,topic limit 12)d),'[]'::jsonb)
 ) into result;
 return result;
end; $$;
revoke all on function public.qb_monitor_intelligence(uuid,int) from public,anon,authenticated;
grant execute on function public.qb_monitor_intelligence(uuid,int) to authenticated;
commit;
