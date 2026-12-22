begin;

-- Student-facing feedback lives in a separate table. Nothing previously
-- recorded in pedagogical_notes is copied or published automatically.
create table if not exists public.essay_monitoring_feedback (
 booking_id uuid primary key references public.monitoring_availability_slots(id) on delete cascade,
 student_id uuid not null references public.profiles(id) on delete cascade,
 author_id uuid not null references public.profiles(id),
 title text not null default '' check(length(title)<=300),
 score numeric,
 score_max numeric,
 feedback text not null default '' check(length(feedback)<=5000),
 improvements text not null default '' check(length(improvements)<=5000),
 next_steps text not null default '' check(length(next_steps)<=5000),
 published boolean not null default false,
 published_at timestamptz,
 updated_at timestamptz not null default now(),
 check ((score is null and score_max is null) or
  (score is not null and score_max is not null and score_max>0 and score_max<=1000000 and score>=0 and score<=score_max)),
 check (not published or (published_at is not null and
  (score is not null or length(btrim(feedback||improvements||next_steps))>0)))
);
create index if not exists essay_monitoring_feedback_student_date_idx
 on public.essay_monitoring_feedback(student_id,published_at desc) where published;
alter table public.essay_monitoring_feedback enable row level security;
revoke all on public.essay_monitoring_feedback from public,anon,authenticated;
grant select on public.essay_monitoring_feedback to authenticated;
drop policy if exists essay_monitoring_feedback_student_read on public.essay_monitoring_feedback;
create policy essay_monitoring_feedback_student_read on public.essay_monitoring_feedback
 for select to authenticated using (published and student_id=auth.uid());

-- Allow attendance records that contain only a student-facing assessment.
alter table public.pedagogical_notes drop constraint if exists pedagogical_notes_observations_check;
alter table public.pedagogical_notes add constraint pedagogical_notes_observations_check check (
 length(btrim(observations))<=5000 and (monitoring_report or length(btrim(observations))>=1)
);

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

create or replace function public.get_essay_monitoring_report(target_booking uuid,target_student uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  if not ('essay'=any(public.pedagogical_scopes(target_student))) then return null; end if;
  select jsonb_build_object('id',s.id,'starts_at',s.starts_at,'ends_at',s.ends_at,
    'can_record',s.starts_at<=now(),'report_id',n.id,'observations',n.observations,
    'improvements',n.improvements,'next_steps',n.next_steps,'score',n.score,'score_max',n.score_max,
    'updated_at',n.updated_at,'student_feedback',case when f.booking_id is not null then to_jsonb(f) else null end)
  into result from public.monitoring_availability_slots s
  left join public.pedagogical_notes n on n.booking_id=s.id and n.monitoring_report
  left join public.essay_monitoring_feedback f on f.booking_id=s.id
  where s.id=target_booking and s.created_by=auth.uid() and s.booked_by=target_student and s.status='booked';
  return result;
end; $$;
revoke all on function public.get_essay_monitoring_report(uuid,uuid) from public,anon;
grant execute on function public.get_essay_monitoring_report(uuid,uuid) to authenticated;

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
      'correction'::text as source,null::numeric as score_max,null::text as improvements,null::text as next_steps
    from public.essay_corrections c join public.essays e on e.id=c.essay_id
    where e.student_id=target_student and c.status='completed'
    union all
    select f.booking_id,coalesce(nullif(f.title,''),'Monitoria de redação'),f.score,f.published_at,f.feedback,
      null::jsonb,'monitoring',f.score_max,f.improvements,f.next_steps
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
