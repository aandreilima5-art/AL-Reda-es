begin;

-- Preserve the exact model and criteria saved with a monitoring report,
-- including when the administration later archives or edits the model.
alter table public.essay_monitoring_feedback
 add column if not exists rubric_id uuid,
 add column if not exists rubric_snapshot jsonb not null default '{}'::jsonb,
 add column if not exists criterion_scores jsonb not null default '[]'::jsonb;
alter table public.essay_monitoring_feedback drop constraint if exists monitoring_feedback_rubric_shape;
alter table public.essay_monitoring_feedback add constraint monitoring_feedback_rubric_shape check (
 jsonb_typeof(rubric_snapshot)='object' and jsonb_typeof(criterion_scores)='array'
 and ((rubric_id is null and rubric_snapshot='{}'::jsonb and criterion_scores='[]'::jsonb)
   or (rubric_id is not null and rubric_snapshot->>'id'=rubric_id::text and jsonb_array_length(criterion_scores)>0))
);

-- Only the professional assigned to the booked monitoring may obtain active
-- correction models for that meeting. The models are maintained by admin.
create or replace function public.list_essay_monitoring_rubrics(target_booking uuid,target_student uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if not ('essay'=any(public.pedagogical_scopes(target_student))) or not exists(
  select 1 from public.monitoring_availability_slots s where s.id=target_booking
   and s.created_by=auth.uid() and s.booked_by=target_student and s.status='booked')
 then raise exception 'Sem permissão para consultar modelos deste atendimento.'; end if;
 select coalesce(jsonb_agg(to_jsonb(m) order by m.title,m.id),'[]'::jsonb) into result from (
  select r.id,r.title,r.max_score,r.instructions,
   coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'title',c.title,'description',c.description,
    'max_score',c.max_score,'sort_order',c.sort_order) order by c.sort_order,c.id)
    from public.rubric_criteria c where c.rubric_id=r.id),'[]'::jsonb) as rubric_criteria
  from public.essay_rubrics r where r.is_active and exists(select 1 from public.rubric_criteria c where c.rubric_id=r.id)
 ) m;
 return result;
end; $$;
revoke all on function public.list_essay_monitoring_rubrics(uuid,uuid) from public,anon;
grant execute on function public.list_essay_monitoring_rubrics(uuid,uuid) to authenticated;

create or replace function public.save_essay_monitoring_report_with_feedback(
 target_booking uuid,target_student uuid,target_observations text,target_improvements text,target_next_steps text,
 target_title text,target_score numeric,target_score_max numeric,target_feedback text,
 target_student_improvements text,target_student_next_steps text,target_publish boolean)
returns uuid language plpgsql security definer set search_path='' as $$
declare slot_row public.monitoring_availability_slots%rowtype; result uuid; has_assessment boolean; publish_now boolean;
begin
 if not ('essay'=any(public.pedagogical_scopes(target_student))) then
  raise exception 'Sem permissão para registrar este atendimento.'; end if;
 select * into slot_row from public.monitoring_availability_slots s where s.id=target_booking
  and s.created_by=auth.uid() and s.booked_by=target_student and s.status='booked' for update;
 if not found or slot_row.starts_at>now() then raise exception 'Atendimento não iniciado ou inválido.'; end if;
 if exists(select 1 from public.essay_monitoring_feedback f where f.booking_id=target_booking and f.rubric_id is not null)
 then raise exception 'Atualize a página para editar esta correção por competências.'; end if;
 if length(btrim(coalesce(target_observations,'')))>5000 or length(coalesce(target_improvements,''))>5000
  or length(coalesce(target_next_steps,''))>5000 or length(coalesce(target_title,''))>300
  or length(coalesce(target_feedback,''))>5000 or length(coalesce(target_student_improvements,''))>5000
  or length(coalesce(target_student_next_steps,''))>5000 then raise exception 'Revise o tamanho dos campos.'; end if;
 if not ((target_score is null and target_score_max is null) or
  (target_score is not null and target_score_max is not null and target_score_max>0
   and target_score_max<=1000000 and target_score>=0 and target_score<=target_score_max)) then
  raise exception 'A nota deve estar entre zero e a nota máxima informada.'; end if;
 has_assessment:=target_score is not null or length(btrim(coalesce(target_feedback,'')||coalesce(target_student_improvements,'')||coalesce(target_student_next_steps,'')))>0;
 if not has_assessment and length(btrim(coalesce(target_observations,'')||coalesce(target_improvements,'')||coalesce(target_next_steps,'')))=0
  and not exists(select 1 from public.pedagogical_notes n where n.booking_id=target_booking and n.monitoring_report)
 then raise exception 'Preencha a devolutiva ou uma anotação interna.'; end if;
 publish_now:=coalesce(target_publish,false) and has_assessment;
 insert into public.pedagogical_notes(student_id,author_id,service,booking_id,observations,improvements,next_steps,monitoring_report,score,score_max)
 values(target_student,auth.uid(),'essay',target_booking,btrim(coalesce(target_observations,'')),btrim(coalesce(target_improvements,'')),
  btrim(coalesce(target_next_steps,'')),true,target_score,target_score_max)
 on conflict (booking_id) where monitoring_report do update set observations=excluded.observations,
  improvements=excluded.improvements,next_steps=excluded.next_steps,
  score=case when excluded.score is null and not exists(select 1 from public.essay_monitoring_feedback f where f.booking_id=target_booking) then pedagogical_notes.score else excluded.score end,
  score_max=case when excluded.score is null and not exists(select 1 from public.essay_monitoring_feedback f where f.booking_id=target_booking) then pedagogical_notes.score_max else excluded.score_max end,
  updated_at=now() returning id into result;
 if has_assessment or length(btrim(coalesce(target_title,'')))>0
  or exists(select 1 from public.essay_monitoring_feedback f where f.booking_id=target_booking) then
  insert into public.essay_monitoring_feedback(booking_id,student_id,author_id,title,score,score_max,feedback,improvements,next_steps,published,published_at)
  values(target_booking,target_student,auth.uid(),btrim(coalesce(target_title,'')),target_score,target_score_max,
   btrim(coalesce(target_feedback,'')),btrim(coalesce(target_student_improvements,'')),btrim(coalesce(target_student_next_steps,'')),
   publish_now,case when publish_now then now() else null end)
  on conflict(booking_id) do update set title=excluded.title,score=excluded.score,score_max=excluded.score_max,
   feedback=excluded.feedback,improvements=excluded.improvements,next_steps=excluded.next_steps,published=excluded.published,
   published_at=case when excluded.published and essay_monitoring_feedback.published then essay_monitoring_feedback.published_at else excluded.published_at end,
   updated_at=now();
 end if;
 return result;
end; $$;
revoke all on function public.save_essay_monitoring_report_with_feedback(uuid,uuid,text,text,text,text,numeric,numeric,text,text,text,boolean) from public,anon;
grant execute on function public.save_essay_monitoring_report_with_feedback(uuid,uuid,text,text,text,text,numeric,numeric,text,text,text,boolean) to authenticated;

create or replace function public.save_essay_monitoring_report_with_rubric(
 target_booking uuid,target_student uuid,target_observations text,target_improvements text,target_next_steps text,
 target_title text,target_score numeric,target_score_max numeric,target_feedback text,
 target_student_improvements text,target_student_next_steps text,target_publish boolean, target_rubric uuid,target_criteria jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare slot_row public.monitoring_availability_slots%rowtype; result uuid; has_assessment boolean; publish_now boolean;
 snapshot jsonb:='{}'::jsonb; grade_rows jsonb:='[]'::jsonb; criterion jsonb; entry jsonb;
 criterion_id text; grade numeric; maximum numeric; total numeric:=0; max_total numeric:=0;
 all_graded boolean:=true; all_explained boolean:=true; comment_text text; previous_feedback public.essay_monitoring_feedback%rowtype;
begin
 if not ('essay'=any(public.pedagogical_scopes(target_student))) then
  raise exception 'Sem permissão para registrar este atendimento.'; end if;
 select * into slot_row from public.monitoring_availability_slots s where s.id=target_booking
  and s.created_by=auth.uid() and s.booked_by=target_student and s.status='booked' for update;
 if not found or slot_row.starts_at>now() then raise exception 'Atendimento não iniciado ou inválido.'; end if;
 if length(btrim(coalesce(target_observations,'')))>5000 or length(coalesce(target_improvements,''))>5000
  or length(coalesce(target_next_steps,''))>5000 or length(coalesce(target_title,''))>300
  or length(coalesce(target_feedback,''))>5000 or length(coalesce(target_student_improvements,''))>5000
  or length(coalesce(target_student_next_steps,''))>5000 then raise exception 'Revise o tamanho dos campos.'; end if;
 -- Scores and criterion definitions come from the database, never the browser.
 select * into previous_feedback from public.essay_monitoring_feedback f where f.booking_id=target_booking;
 if target_rubric is not null then
  if previous_feedback.rubric_id=target_rubric and jsonb_typeof(previous_feedback.rubric_snapshot->'criteria')='array' then
   snapshot:=previous_feedback.rubric_snapshot;
  else
   select jsonb_build_object('id',r.id,'title',r.title,'max_score',r.max_score,'instructions',r.instructions,
      'criteria',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'title',c.title,'description',c.description,
       'max_score',c.max_score,'sort_order',c.sort_order) order by c.sort_order,c.id)
       from public.rubric_criteria c where c.rubric_id=r.id),'[]'::jsonb))
    into snapshot from public.essay_rubrics r where r.id=target_rubric and r.is_active;
  end if;
  if snapshot is null or jsonb_typeof(snapshot->'criteria') is distinct from 'array' or jsonb_array_length(snapshot->'criteria')=0
    or jsonb_array_length(snapshot->'criteria')>100 then raise exception 'Modelo de correção indisponível ou inválido.'; end if;
  if jsonb_typeof(target_criteria) is distinct from 'object'
    or (select count(*) from jsonb_object_keys(target_criteria))<>jsonb_array_length(snapshot->'criteria')
    then raise exception 'Critérios incompatíveis com o modelo.'; end if;
  for criterion in select value from jsonb_array_elements(snapshot->'criteria') loop
   criterion_id:=criterion->>'id'; entry:=target_criteria->criterion_id; maximum:=(criterion->>'max_score')::numeric;
   if jsonb_typeof(entry) is distinct from 'object' or not entry?'score' or jsonb_typeof(entry->'score') not in ('number','null')
     or jsonb_typeof(entry->'feedback') is distinct from 'string' then raise exception 'Critério inválido.'; end if;
   grade:=(entry->>'score')::numeric; comment_text:=btrim(entry->>'feedback');
   if grade is not null and (grade<0 or grade>maximum or grade<>round(grade,2)) then raise exception 'Nota inválida por competência.'; end if;
   if length(comment_text)>5000 then raise exception 'Devolutiva por competência muito longa.'; end if;
   if grade is null then all_graded:=false; else total:=total+grade; end if;
   if length(comment_text)=0 then all_explained:=false; end if;
   max_total:=max_total+maximum;
   grade_rows:=grade_rows||jsonb_build_array(jsonb_build_object('criterion_id',criterion_id,'title',criterion->>'title',
    'max_score',maximum,'score',grade,'feedback',comment_text));
  end loop;
  if max_total<>(snapshot->>'max_score')::numeric or max_total<=0 or max_total>1000000 then raise exception 'Escala do modelo inválida.'; end if;
  if coalesce(target_publish,false) and (not all_graded or not all_explained) then
    raise exception 'Preencha a nota e a devolutiva de cada competência antes de publicar.'; end if;
  target_score:=case when all_graded then total else null end;
  target_score_max:=case when all_graded then max_total else null end;
 else
  if coalesce(target_criteria,'{}'::jsonb)<>'{}'::jsonb then raise exception 'Escolha um modelo de correção.'; end if;
 end if;
 if not ((target_score is null and target_score_max is null) or
  (target_score is not null and target_score_max is not null and target_score_max>0
   and target_score_max<=1000000 and target_score>=0 and target_score<=target_score_max)) then
  raise exception 'A nota deve estar entre zero e a nota máxima informada.'; end if;
 has_assessment:=target_rubric is not null or target_score is not null or length(btrim(coalesce(target_feedback,'')||coalesce(target_student_improvements,'')||coalesce(target_student_next_steps,'')))>0;
 if not has_assessment and length(btrim(coalesce(target_observations,'')||coalesce(target_improvements,'')||coalesce(target_next_steps,'')))=0
  and not exists(select 1 from public.pedagogical_notes n where n.booking_id=target_booking and n.monitoring_report)
 then raise exception 'Preencha a devolutiva ou uma anotação interna.'; end if;
 publish_now:=coalesce(target_publish,false) and has_assessment;
 insert into public.pedagogical_notes(student_id,author_id,service,booking_id,observations,improvements,next_steps,monitoring_report,score,score_max)
 values(target_student,auth.uid(),'essay',target_booking,btrim(coalesce(target_observations,'')),btrim(coalesce(target_improvements,'')),
  btrim(coalesce(target_next_steps,'')),true,target_score,target_score_max)
 on conflict (booking_id) where monitoring_report do update set observations=excluded.observations,
  improvements=excluded.improvements,next_steps=excluded.next_steps,
  score=case when excluded.score is null and target_rubric is null and not exists(select 1 from public.essay_monitoring_feedback f where f.booking_id=target_booking) then pedagogical_notes.score else excluded.score end,
  score_max=case when excluded.score is null and target_rubric is null and not exists(select 1 from public.essay_monitoring_feedback f where f.booking_id=target_booking) then pedagogical_notes.score_max else excluded.score_max end,
  updated_at=now() returning id into result;
 if has_assessment or length(btrim(coalesce(target_title,'')))>0
  or exists(select 1 from public.essay_monitoring_feedback f where f.booking_id=target_booking) then
  insert into public.essay_monitoring_feedback(booking_id,student_id,author_id,title,score,score_max,feedback,improvements,next_steps,published,published_at,rubric_id,rubric_snapshot,criterion_scores)
  values(target_booking,target_student,auth.uid(),btrim(coalesce(target_title,'')),target_score,target_score_max,
   btrim(coalesce(target_feedback,'')),btrim(coalesce(target_student_improvements,'')),btrim(coalesce(target_student_next_steps,'')),
   publish_now,case when publish_now then now() else null end,target_rubric,snapshot,grade_rows)
  on conflict(booking_id) do update set title=excluded.title,score=excluded.score,score_max=excluded.score_max,
   feedback=excluded.feedback,improvements=excluded.improvements,next_steps=excluded.next_steps,published=excluded.published,
   published_at=case when excluded.published and essay_monitoring_feedback.published then essay_monitoring_feedback.published_at else excluded.published_at end,
   rubric_id=excluded.rubric_id,rubric_snapshot=excluded.rubric_snapshot,criterion_scores=excluded.criterion_scores,updated_at=now();
 end if;
 return result;
end; $$;
revoke all on function public.save_essay_monitoring_report_with_rubric(uuid,uuid,text,text,text,text,numeric,numeric,text,text,text,boolean,uuid,jsonb) from public,anon;
grant execute on function public.save_essay_monitoring_report_with_rubric(uuid,uuid,text,text,text,text,numeric,numeric,text,text,text,boolean,uuid,jsonb) to authenticated;

create or replace function public.get_pedagogical_profile(target_student uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare scopes text[]:=public.pedagogical_scopes(target_student); full_view boolean; actor uuid:=auth.uid();
 student jsonb; notes jsonb; credits jsonb; essays jsonb:='[]'; exams jsonb:='[]'; encounters jsonb; goals jsonb:='[]'; assessments jsonb:='[]';
begin
 if cardinality(scopes)=0 then raise exception 'Perfil indisponível ou sem permissão.'; end if;
 full_view:=scopes && array['admin','mentorship'];
 select jsonb_build_object('id',p.id,'name',p.full_name,'created_at',p.created_at) into student from public.profiles p where p.id=target_student;
 select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at desc),'[]') into notes from (
  select n.id,n.service,n.booking_id,n.observations,n.improvements,n.next_steps,n.created_at,n.monitoring_report,n.score,n.score_max,n.updated_at,p.full_name as author_name,
    case when f.booking_id is not null then to_jsonb(f) else null end as student_feedback
  from public.pedagogical_notes n join public.profiles p on p.id=n.author_id
  left join public.essay_monitoring_feedback f on n.monitoring_report and n.booking_id=f.booking_id
  where n.student_id=target_student and (full_view or (n.author_id=actor and n.service=any(scopes)))
  order by n.created_at desc limit 100
 ) r;
 select coalesce(jsonb_object_agg(w.key,w.balance),'{}') into credits from (
  select 'essay' as key,coalesce(sum(amount_delta),0) as balance from public.essay_credit_transactions where student_id=target_student having full_view or 'essay'=any(scopes)
  union all select 'monitoring',coalesce(sum(amount_delta),0) from public.monitoring_wallet_transactions where student_id=target_student having full_view or 'essay'=any(scopes)
  union all select 'mentorship',coalesce(sum(amount_delta),0) from public.mentorship_credit_transactions where student_id=target_student having full_view
  union all select 'accompaniment',coalesce(sum(amount_delta),0) from public.accompaniment_wallet_transactions where student_id=target_student having full_view or 'simulado'=any(scopes)
  union all select 'privateLesson',coalesce(sum(amount_delta),0) from public.private_lesson_wallet_transactions where student_id=target_student having full_view or 'lesson'=any(scopes)
  union all select 'interactive',coalesce(sum(amount_delta),0) from public.interactive_monitoring_wallet_transactions where student_id=target_student having full_view or 'interactive'=any(scopes)
 ) w;
 if full_view or 'essay'=any(scopes) then
  select coalesce(jsonb_agg(to_jsonb(r) order by r.completed_at desc),'[]') into essays from (
   select * from (
    select c.id,e.title,c.score,c.completed_at,c.general_feedback as feedback,c.criterion_scores,
      'correction'::text as source,null::numeric as score_max,null::text as improvements,null::text as next_steps,c.rubric_snapshot
    from public.essay_corrections c join public.essays e on e.id=c.essay_id
    where e.student_id=target_student and c.status='completed'
    union all
    select f.booking_id,coalesce(nullif(f.title,''),'Monitoria de redação'),f.score,f.published_at,f.feedback,
      f.criterion_scores,'monitoring',f.score_max,f.improvements,f.next_steps,f.rubric_snapshot
    from public.essay_monitoring_feedback f where f.student_id=target_student and f.published
   ) combined order by completed_at desc limit 30
  ) r;
 end if;
 if full_view or 'simulado'=any(scopes) then
  select coalesce(jsonb_agg(to_jsonb(r) order by r.date desc),'[]') into exams from (
   select b.id as booking_id,coalesce(d.exam_title,'Simulado') as exam_title,d.correct_count,d.question_count,d.annulled_count,d.groups,coalesce(d.notes,b.monitor_feedback) as notes,b.score,s.starts_at as date
   from public.accompaniment_bookings b join public.accompaniment_availability_slots s on s.id=b.slot_id left join public.simulado_diagnostics d on b.id=d.booking_id
   where b.student_id=target_student and b.status<>'cancelled' and (d.booking_id is not null or b.status='completed') order by s.starts_at desc limit 30
  ) r;
  select coalesce(jsonb_agg(to_jsonb(r) order by r.updated_at desc),'[]') into assessments from (
   select a.booking_id,a.difficulty,a.coverage,a.conclusion,a.justification,a.error_causes,a.updated_at,p.full_name as author_name,d.exam_title
   from public.simulado_pedagogical_assessments a join public.profiles p on p.id=a.author_id join public.simulado_diagnostics d on d.booking_id=a.booking_id
   where a.student_id=target_student and (full_view or a.author_id=actor) order by a.updated_at desc limit 30
  ) r;
 end if;
 select coalesce(jsonb_agg(to_jsonb(r) order by r.starts_at desc),'[]') into encounters from (
  select * from (
   select 'mentorship'::text as service,s.id,s.scheduled_at as starts_at,s.status,p.full_name as professional
   from public.mentorship_sessions s join public.mentorship_enrollments e on e.id=s.enrollment_id left join public.profiles p on p.id=e.mentor_id
   where e.student_id=target_student and (full_view or e.mentor_id=actor and 'mentorship'=any(scopes))
   union all select 'essay',s.id,s.starts_at,case when s.status='booked' and exists(select 1 from public.pedagogical_notes n where n.booking_id=s.id and n.monitoring_report) then 'recorded' when s.status='booked' and s.starts_at<=now() then 'record_pending' else s.status end,p.full_name from public.monitoring_availability_slots s left join public.profiles p on p.id=s.created_by
   where s.booked_by=target_student and (full_view or s.created_by=actor and 'essay'=any(scopes))
   union all select 'simulado',b.id,s.starts_at,b.status,p.full_name from public.accompaniment_bookings b join public.accompaniment_availability_slots s on s.id=b.slot_id left join public.profiles p on p.id=b.monitor_id
   where b.student_id=target_student and (full_view or b.monitor_id=actor and 'simulado'=any(scopes))
   union all select 'lesson',r.id,coalesce(r.requested_at,r.created_at),r.status,p.full_name from public.private_lesson_requests r left join public.profiles p on p.id=r.teacher_id
   where r.student_id=target_student and (full_view or r.teacher_id=actor and 'lesson'=any(scopes))
   union all select 'interactive',q.id,s.starts_at,s.status,p.full_name from public.interactive_monitoring_questions q join public.interactive_monitoring_sessions s on s.id=q.session_id left join public.profiles p on p.id=s.created_by
   where q.student_id=target_student and (full_view or s.created_by=actor and 'interactive'=any(scopes))
  ) all_events order by starts_at desc limit 60
 ) r;
 if full_view then
  select coalesce(jsonb_agg(to_jsonb(r) order by r.due_date nulls last),'[]') into goals from (
   select g.id,g.title,g.status,g.due_date from public.mentorship_goals g join public.mentorship_enrollments e on e.id=g.enrollment_id where e.student_id=target_student and e.status='active' order by g.due_date nulls last limit 60
  ) r;
 end if;
 return jsonb_build_object('student',student,'scopes',scopes,'notes',notes,'credits',credits,'essays',essays,'exams',exams,'encounters',encounters,'goals',goals,'assessments',assessments);
end; $$;
revoke all on function public.get_pedagogical_profile(uuid) from public,anon;
grant execute on function public.get_pedagogical_profile(uuid) to authenticated;


commit;
