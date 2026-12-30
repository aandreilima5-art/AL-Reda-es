-- Shared weekly themes: only global, published, already-started proposals for a partner.
-- Every fixture is rolled back. Run with database migration/test privileges.
begin;
do $$
declare inst uuid:=gen_random_uuid(); student uuid:=gen_random_uuid(); admin uuid:=gen_random_uuid(); cls uuid; plan uuid; prompt uuid; weekly uuid; future_topic uuid; unpublished_topic uuid; course_topic uuid; course uuid; resolved uuid; essay uuid;
begin
 insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values
 (student,'weekly-partner-fixture-'||student||'@example.invalid',now(),'{"full_name":"Weekly fixture"}'),
 (admin,'weekly-admin-fixture-'||admin||'@example.invalid',now(),'{"full_name":"Weekly admin fixture"}');
 insert into public.profiles(id,role) values(student,'account'),(admin,'admin') on conflict(id) do update set role=excluded.role;
 insert into public.partner_institutions(id,name,slug,kind,active) values(inst,'Weekly fixture school','weekly-'||inst,'school',true);
 insert into public.partner_classes(institution_id,name) values(inst,'Weekly fixture class') returning id into cls;
 insert into public.partner_plans(institution_id,name,price,essay_credits,monitoring_credits) values(inst,'Weekly fixture plan',50,2,0) returning id into plan;
 perform public.partner_link_member(student,inst,'student',cls,plan);
 perform public.partner_release_cycle(inst,date_trunc('month',now() at time zone 'America/Recife')::date);
 insert into public.essay_prompts(title,statement,status,created_by) values('Weekly fixture title','Weekly fixture proposal','published',admin) returning id into prompt;
 insert into public.dashboard_content(content_type,title,body,essay_prompt_id,published,pinned,starts_at,ends_at,created_by)
 values('weekly_topic','Weekly fixture title','Weekly fixture proposal',prompt,true,true,now(),now()+interval '7 days',admin) returning id into weekly;
 insert into public.dashboard_content(content_type,title,body,published,pinned,starts_at,created_by)
 values('weekly_topic','Future fixture','Future proposal',true,true,now()+interval '1 day',admin) returning id into future_topic;
 insert into public.dashboard_content(content_type,title,body,published,pinned,starts_at,created_by)
 values('weekly_topic','Unpublished fixture','Unpublished proposal',false,true,now(),admin) returning id into unpublished_topic;
 select id into course from public.courses limit 1;
 if course is not null then
  insert into public.dashboard_content(content_type,title,body,course_id,published,pinned,starts_at,created_by)
  values('weekly_topic','Course fixture','Course proposal',course,true,true,now(),admin) returning id into course_topic;
 end if;
 perform set_config('request.jwt.claim.sub',student::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',student,'role','authenticated')::text,true);
 if not exists(select 1 from public.list_student_weekly_essay_topics() t where t.id=weekly and t.course_id is null and t.is_current) then raise exception 'Global weekly theme unavailable'; end if;
 if exists(select 1 from public.list_student_weekly_essay_topics() t where t.id in(future_topic,unpublished_topic,course_topic)) then raise exception 'Ineligible topic exposed'; end if;
 select r.prompt_id into resolved from public.resolve_student_weekly_essay_topic(weekly) r where r.course_id is null;
 if resolved is distinct from prompt then raise exception 'Existing bank prompt not reused'; end if;
 if course_topic is not null then
  begin
   perform public.resolve_student_weekly_essay_topic(course_topic);
   raise exception 'Course-only topic could be resolved';
  exception when others then if SQLERRM<>'Tema semanal indisponível para este aluno.' then raise; end if; end;
 end if;
 insert into public.essays(student_id,prompt_id,title,submission_text) values(student,resolved,'Fixture essay','Fixture text') returning id into essay;
 perform public.submit_essay_to_queue(essay);
 if not exists(select 1 from public.essays e where e.id=essay and e.prompt_id=prompt and e.course_id is null and e.status='submitted') then raise exception 'Global prompt not attached to shared queue submission'; end if;
 if (select sum(amount_delta) from public.essay_credit_transactions where student_id=student)<>1 then raise exception 'Incorrect credit debit'; end if;
end $$;
select 'PASS: shared weekly theme, one bank prompt, course-only/future/unpublished excluded, common queue and one debit' as result;
rollback;
