begin;

-- Keep the published weekly topic and its essay-bank prompt linked without
-- exposing expired announcements or future/unpublished content.
alter table public.dashboard_content add column if not exists essay_prompt_id uuid references public.essay_prompts(id) on delete set null;

create or replace function public.list_student_weekly_essay_topics()
returns table(id uuid,title text,body text,course_id uuid,starts_at timestamptz,is_current boolean)
language sql stable security definer set search_path='' as $$
 with eligible as (
   select d.id,d.title,d.body,d.course_id,d.starts_at,d.ends_at,d.pinned
   from public.dashboard_content d
   where d.content_type='weekly_topic' and d.published and d.starts_at<=now()
     and exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='student')
     and (d.course_id is null or exists(
       select 1 from public.course_enrollments e where e.student_id=auth.uid()
       and e.course_id=d.course_id and e.status='active'
       and e.starts_at<=now() and (e.ends_at is null or e.ends_at>now())
     ))
 ), current_topic as (
   select e.id from eligible e where e.ends_at is null or e.ends_at>now()
   order by e.pinned desc,e.starts_at desc,e.id limit 1
 ), recent as (
   select e.id from eligible e where not exists(select 1 from current_topic c where c.id=e.id)
   order by e.starts_at desc,e.id limit 3
 )
 select e.id,e.title,e.body,e.course_id,e.starts_at,exists(select 1 from current_topic c where c.id=e.id)
 from eligible e where exists(select 1 from current_topic c where c.id=e.id) or exists(select 1 from recent r where r.id=e.id)
 order by 6 desc,e.starts_at desc,e.id;
$$;
revoke all on function public.list_student_weekly_essay_topics() from public,anon;
grant execute on function public.list_student_weekly_essay_topics() to authenticated;

-- Resolve only a currently selectable weekly publication. Create its bank
-- record once, or reuse a unique exact match; do not guess an existing axis.
create or replace function public.resolve_student_weekly_essay_topic(target_topic_id uuid)
returns table(prompt_id uuid,course_id uuid,title text)
language plpgsql security definer set search_path='' as $$
declare topic public.dashboard_content%rowtype; resolved_id uuid; matches uuid[];
begin
 select * into topic from public.dashboard_content d where d.id=target_topic_id for update;
 if not found or topic.content_type<>'weekly_topic' or not topic.published or topic.starts_at>now()
   or (topic.course_id is not null and not exists(select 1 from public.course_enrollments e where e.student_id=auth.uid() and e.course_id=topic.course_id and e.status='active' and e.starts_at<=now() and (e.ends_at is null or e.ends_at>now())))
   or not exists(select 1 from public.list_student_weekly_essay_topics() t where t.id=target_topic_id) then
   raise exception 'Tema semanal indisponível para este aluno.';
 end if;
 if topic.essay_prompt_id is not null then
   select p.id into resolved_id from public.essay_prompts p where p.id=topic.essay_prompt_id
     and p.course_id is not distinct from topic.course_id and p.title=topic.title and p.statement=topic.body and p.status='published';
 end if;
 if resolved_id is null then
   select array_agg(p.id) into matches from public.essay_prompts p
   where p.course_id is not distinct from topic.course_id and p.title=topic.title and p.statement=topic.body and p.status='published';
   if array_length(matches,1)=1 then resolved_id:=matches[1]; end if;
   if resolved_id is null then
     insert into public.essay_prompts(course_id,title,statement,status,created_by)
     values(topic.course_id,topic.title,topic.body,'published',(select p.id from public.profiles p where p.id=topic.created_by))
     returning id into resolved_id;
   end if;
   update public.dashboard_content d set essay_prompt_id=resolved_id where d.id=topic.id;
 end if;
 return query select resolved_id,topic.course_id,topic.title;
end; $$;
revoke all on function public.resolve_student_weekly_essay_topic(uuid) from public,anon;
grant execute on function public.resolve_student_weekly_essay_topic(uuid) to authenticated;

-- Students and assigned correctors can read the selected prompt on an
-- existing essay even if the topic later expires or the bank is archived.
drop policy if exists essay_prompts_read_submission_participant on public.essay_prompts;
create policy essay_prompts_read_submission_participant on public.essay_prompts for select to authenticated
using (exists(select 1 from public.essays e where e.prompt_id=essay_prompts.id
  and (e.student_id=auth.uid() or public.is_assigned_corrector(e.id))));

commit;
