-- The question table remains private. Expose only the classification/source
-- metadata from questions the caller is allowed to see, never their answers.
create or replace function public.qb_question_filter_options(p_staff boolean default false)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or (p_staff and not public.qb_staff()) or (not p_staff and not public.qb_access()) then
  raise exception 'Acesso negado.';
 end if;
 return coalesce((select jsonb_agg(to_jsonb(f)) from (
  select q.subject_id,s.name as subject_name,q.topic_id,t.name as topic_name,t.subtopic,
    q.board,q.exam_name,q.exam_year,q.difficulty,q.kind,q.status,count(*) as question_count
  from public.qb_questions q
  join public.private_lesson_subjects s on s.id=q.subject_id
  left join public.qb_topics t on t.id=q.topic_id
  where (p_staff and (public.is_admin() or q.author_id=auth.uid() or q.status='published'))
    or (not p_staff and q.status='published' and not q.annulled)
  group by q.subject_id,s.name,q.topic_id,t.name,t.subtopic,q.board,q.exam_name,q.exam_year,q.difficulty,q.kind,q.status
 )f),'[]'::jsonb);
end; $$;

-- Exact source values from the dropdown; the subject and topic names are
-- shared independently of exam/board. Keep legacy free search for internal
-- callers (e.g. exam builder) without exposing a text field in the filters.
create or replace function public.qb_filter_metadata_match(q public.qb_questions,p_filters jsonb)
returns boolean language sql stable set search_path='' as $$
 select
 (coalesce(p_filters->>'subject','')='' or q.subject_id::text=p_filters->>'subject') and
 (coalesce(p_filters->>'topic','')='' or q.topic_id::text=p_filters->>'topic') and
 (coalesce(p_filters->>'topic_name','')='' or exists(
   select 1 from public.qb_topics t where t.id=q.topic_id and lower(t.name)=lower(p_filters->>'topic_name'))) and
 (coalesce(p_filters->>'difficulty','')='' or q.difficulty=p_filters->>'difficulty') and
 (coalesce(p_filters->>'board','')='' or q.board=p_filters->>'board') and
 (coalesce(p_filters->>'exam','')='' or q.exam_name=p_filters->>'exam') and
 (coalesce(p_filters->>'year','')='' or q.exam_year::text=p_filters->>'year') and
 (coalesce(p_filters->>'search','')='' or q.stem ilike '%'||left(p_filters->>'search',140)||'%') and
 (coalesce(p_filters->>'kind','')='' or q.kind=p_filters->>'kind');
$$;
create or replace function public.qb_matches(q public.qb_questions,p_filters jsonb)
returns boolean language sql stable set search_path='' as $$
 select q.status='published' and not q.annulled and public.qb_filter_metadata_match(q,p_filters);
$$;

create or replace function public.qb_staff_questions_filtered(p_status text default 'all',p_filters jsonb default '{}'::jsonb,p_offset int default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not public.qb_staff() then raise exception 'Acesso restrito aos profissionais.'; end if;
 return coalesce((select jsonb_agg(to_jsonb(z) order by z.created_at desc,z.id) from (
  select q.*,s.name as subject_name,t.name as topic_name,t.subtopic
  from public.qb_questions q
  join public.private_lesson_subjects s on s.id=q.subject_id
  left join public.qb_topics t on t.id=q.topic_id
  where (public.is_admin() or q.author_id=auth.uid() or q.status='published')
  and (p_status='all' or q.status=p_status)
  and public.qb_filter_metadata_match(q,p_filters)
  order by q.created_at desc,q.id limit 31 offset greatest(coalesce(p_offset,0),0)
 )z),'[]'::jsonb);
end; $$;
revoke all on function public.qb_question_filter_options(boolean),public.qb_staff_questions_filtered(text,jsonb,int),public.qb_filter_metadata_match(public.qb_questions,jsonb) from public,anon,authenticated;
grant execute on function public.qb_question_filter_options(boolean),public.qb_staff_questions_filtered(text,jsonb,int) to authenticated;
