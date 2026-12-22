begin;

-- Centralized, internal profile: server-side scope is based on the actual
-- assignment, not on the route, client-provided role or the student's UUID.
create or replace function public.pedagogical_scopes(target_student uuid)
returns text[] language plpgsql stable security definer set search_path='' as $$
declare actor uuid := auth.uid(); scopes text[] := array[]::text[];
begin
 if actor is null or actor=target_student or not exists(select 1 from public.profiles where id=target_student and role='student') then return scopes; end if;
 if public.is_admin() then return array['admin']; end if;
 if exists(select 1 from public.mentorship_enrollments e join public.mentor_profiles m on m.profile_id=e.mentor_id and m.is_enabled where e.student_id=target_student and e.mentor_id=actor and e.status='active') then scopes:=array_append(scopes,'mentorship'); end if;
 if exists(select 1 from public.corrector_profiles c where c.profile_id=actor and c.is_enabled) and (
   exists(select 1 from public.monitoring_availability_slots s where s.created_by=actor and s.booked_by=target_student and s.status='booked')
   or exists(select 1 from public.essay_assignments a join public.essays e on e.id=a.essay_id where a.corrector_id=actor and e.student_id=target_student and a.status in ('active','completed'))
 ) then scopes:=array_append(scopes,'essay'); end if;
 if exists(select 1 from public.accompaniment_monitor_profiles m join public.accompaniment_bookings b on b.monitor_id=m.profile_id where m.profile_id=actor and m.is_enabled and b.student_id=target_student and b.status<>'cancelled') then scopes:=array_append(scopes,'simulado'); end if;
 if exists(select 1 from public.private_teacher_profiles t join public.private_lesson_requests r on r.teacher_id=t.profile_id where t.profile_id=actor and t.is_enabled and r.student_id=target_student and r.status in ('pending','accepted','scheduled','completed')) then scopes:=array_append(scopes,'lesson'); end if;
 if exists(select 1 from public.interactive_monitor_profiles m where m.profile_id=actor and m.is_enabled) and (
   exists(select 1 from public.interactive_monitoring_questions q join public.interactive_monitoring_sessions s on s.id=q.session_id where q.student_id=target_student and s.created_by=actor and s.status<>'cancelled')
   or exists(select 1 from public.student_general_questions q where q.student_id=target_student and q.answered_by=actor)
 ) then scopes:=array_append(scopes,'interactive'); end if;
 return scopes;
end; $$;
revoke all on function public.pedagogical_scopes(uuid) from public,anon;
grant execute on function public.pedagogical_scopes(uuid) to authenticated;

create table if not exists public.pedagogical_notes (
 id uuid primary key default gen_random_uuid(),
 student_id uuid not null references public.profiles(id) on delete cascade,
 author_id uuid not null references public.profiles(id) on delete restrict,
 service text not null check(service in ('admin','mentorship','essay','simulado','lesson','interactive')),
 booking_id uuid,
 observations text not null check(length(btrim(observations)) between 1 and 5000),
 improvements text not null default '' check(length(improvements)<=5000),
 next_steps text not null default '' check(length(next_steps)<=5000),
 created_at timestamptz not null default now()
);
create index if not exists pedagogical_notes_student_idx on public.pedagogical_notes(student_id,created_at desc);
alter table public.pedagogical_notes enable row level security;
revoke all on public.pedagogical_notes from public,anon,authenticated;
-- No direct client write or read; even author access is rechecked every time.

create or replace function public.add_pedagogical_note(target_student uuid,target_service text,target_observations text,target_improvements text,target_next_steps text,target_booking uuid default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare scopes text[]:=public.pedagogical_scopes(target_student); result uuid;
begin
 if not (coalesce(target_service=any(scopes),false)) then raise exception 'Sem permissão para registrar este atendimento.'; end if;
 if length(btrim(coalesce(target_observations,''))) not between 1 and 5000
 or length(coalesce(target_improvements,''))>5000 or length(coalesce(target_next_steps,''))>5000 then raise exception 'Revise as anotações do atendimento.'; end if;
 if target_booking is not null and not (
  (target_service='mentorship' and exists(select 1 from public.mentorship_sessions s join public.mentorship_enrollments e on e.id=s.enrollment_id where s.id=target_booking and e.student_id=target_student and e.mentor_id=auth.uid()))
  or (target_service='essay' and exists(select 1 from public.monitoring_availability_slots s where s.id=target_booking and s.booked_by=target_student and s.created_by=auth.uid() and s.status='booked'))
  or (target_service='simulado' and exists(select 1 from public.accompaniment_bookings b where b.id=target_booking and b.student_id=target_student and b.monitor_id=auth.uid() and b.status<>'cancelled'))
  or (target_service='lesson' and exists(select 1 from public.private_lesson_requests r where r.id=target_booking and r.student_id=target_student and r.teacher_id=auth.uid() and r.status in ('pending','accepted','scheduled','completed')))
  or (target_service='interactive' and exists(select 1 from public.interactive_monitoring_questions q join public.interactive_monitoring_sessions s on s.id=q.session_id where q.id=target_booking and q.student_id=target_student and s.created_by=auth.uid()))
 ) then raise exception 'Atendimento não pertence ao profissional ou aluno.'; end if;
 insert into public.pedagogical_notes(student_id,author_id,service,observations,improvements,next_steps,booking_id)
 values(target_student,auth.uid(),target_service,btrim(target_observations),btrim(coalesce(target_improvements,'')),btrim(coalesce(target_next_steps,'')),target_booking) returning id into result;
 return result;
end; $$;
revoke all on function public.add_pedagogical_note(uuid,text,text,text,text,uuid) from public,anon;
grant execute on function public.add_pedagogical_note(uuid,text,text,text,text,uuid) to authenticated;

-- The qualitative interpretation is confidential; do not add it to the
-- existing diagnostic table, whose quantitative report is student-readable.
create table if not exists public.simulado_pedagogical_assessments (
 booking_id uuid primary key references public.simulado_diagnostics(booking_id) on delete cascade,
 student_id uuid not null references public.profiles(id) on delete cascade,
 author_id uuid not null references public.profiles(id) on delete restrict,
 difficulty text not null check(difficulty in ('lower','same','higher','unknown')),
 coverage text not null check(coverage in ('all','partial','none','unknown')),
 conclusion text not null check(conclusion in ('regression','difficulty','content','mixed','stable','improved','unknown')),
 justification text not null check(length(btrim(justification)) between 1 and 5000),
 error_causes jsonb not null default '{}'::jsonb check(jsonb_typeof(error_causes)='object'),
 updated_at timestamptz not null default now()
);
alter table public.simulado_pedagogical_assessments enable row level security;
revoke all on public.simulado_pedagogical_assessments from public,anon,authenticated;
grant select on public.simulado_pedagogical_assessments to authenticated;
drop policy if exists internal_simulado_assessment_read on public.simulado_pedagogical_assessments;
create policy internal_simulado_assessment_read on public.simulado_pedagogical_assessments for select to authenticated using (
 public.pedagogical_scopes(student_id) && array['admin','mentorship'] or
 (author_id=auth.uid() and 'simulado'=any(public.pedagogical_scopes(student_id)))
);

create or replace function public.clear_outdated_simulado_assessment()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.exam_id is distinct from new.exam_id or old.answers is distinct from new.answers then
  delete from public.simulado_pedagogical_assessments where booking_id=new.booking_id;
 end if;
 return new;
end; $$;
drop trigger if exists clear_outdated_simulado_assessment on public.simulado_diagnostics;
create trigger clear_outdated_simulado_assessment after update of exam_id,answers on public.simulado_diagnostics for each row execute function public.clear_outdated_simulado_assessment();

create or replace function public.save_simulado_with_pedagogy(target_booking uuid,target_exam uuid,target_answers jsonb,target_notes text,target_difficulty text,target_coverage text,target_conclusion text,target_justification text,target_causes jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare b public.accompaniment_bookings%rowtype; e public.simulado_exams%rowtype; item record; n integer;
begin
 select * into b from public.accompaniment_bookings where id=target_booking for update;
 if not found or b.monitor_id is distinct from auth.uid() or b.status='cancelled' or not 'simulado'=any(public.pedagogical_scopes(b.student_id)) then raise exception 'Atendimento inválido.'; end if;
 if coalesce(target_difficulty,'') not in ('lower','same','higher','unknown') or coalesce(target_coverage,'') not in ('all','partial','none','unknown') or coalesce(target_conclusion,'') not in ('regression','difficulty','content','mixed','stable','improved','unknown') or length(btrim(coalesce(target_justification,''))) not between 1 and 5000 then raise exception 'Preencha a avaliação e a justificativa pedagógica.'; end if;
 perform public.save_simulado_diagnostic(target_booking,target_exam,target_answers,target_notes);
 select * into e from public.simulado_exams where id=target_exam;
 if jsonb_typeof(target_causes) is distinct from 'object' then raise exception 'Classificação de erros inválida.'; end if;
 for item in select key,value from jsonb_each_text(target_causes) loop
   if item.key !~ '^[1-9][0-9]{0,2}$' then raise exception 'Questão inválida.'; end if;
   n:=item.key::integer;
   if n>e.question_count or (e.questions->(n-1)->>'answer') in ('X',target_answers->>(n-1)) or coalesce(item.value,'') not in ('knowledge','unstudied','interpretation','attention','difficulty','time','recurring','unknown') then raise exception 'Classificação incompatível com a resposta.'; end if;
 end loop;
 insert into public.simulado_pedagogical_assessments(booking_id,student_id,author_id,difficulty,coverage,conclusion,justification,error_causes)
 values(b.id,b.student_id,auth.uid(),target_difficulty,target_coverage,target_conclusion,btrim(target_justification),target_causes)
 on conflict(booking_id) do update set difficulty=excluded.difficulty,coverage=excluded.coverage,conclusion=excluded.conclusion,justification=excluded.justification,error_causes=excluded.error_causes,updated_at=now();
end; $$;
revoke all on function public.save_simulado_with_pedagogy(uuid,uuid,jsonb,text,text,text,text,text,jsonb) from public,anon;
grant execute on function public.save_simulado_with_pedagogy(uuid,uuid,jsonb,text,text,text,text,text,jsonb) to authenticated;

-- A single scoped response, no service-role client or original assessment files.
create or replace function public.get_pedagogical_profile(target_student uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare scopes text[]:=public.pedagogical_scopes(target_student); full_view boolean; actor uuid:=auth.uid();
 student jsonb; notes jsonb; credits jsonb; essays jsonb:='[]'; exams jsonb:='[]'; encounters jsonb; goals jsonb:='[]'; assessments jsonb:='[]';
begin
 if cardinality(scopes)=0 then raise exception 'Perfil indisponível ou sem permissão.'; end if;
 full_view:=scopes && array['admin','mentorship'];
 select jsonb_build_object('id',p.id,'name',p.full_name,'created_at',p.created_at) into student from public.profiles p where p.id=target_student;
 select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at desc),'[]') into notes from (
  select n.id,n.service,n.booking_id,n.observations,n.improvements,n.next_steps,n.created_at,p.full_name as author_name
  from public.pedagogical_notes n join public.profiles p on p.id=n.author_id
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
   select c.id,e.title,c.score,c.completed_at,c.general_feedback as feedback,c.criterion_scores
   from public.essay_corrections c join public.essays e on e.id=c.essay_id
   where e.student_id=target_student and c.status='completed' order by c.completed_at desc limit 30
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
   union all select 'essay',s.id,s.starts_at,s.status,p.full_name from public.monitoring_availability_slots s left join public.profiles p on p.id=s.created_by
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

-- Public-facing mentor photo only; never allow another mentor's object to be written.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('mentor-photos','mentor-photos',true,2097152,array['image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=true,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists mentor_photo_insert on storage.objects;
create policy mentor_photo_insert on storage.objects for insert to authenticated with check (
 bucket_id='mentor-photos' and (storage.foldername(name))[1]=auth.uid()::text and exists(select 1 from public.mentor_profiles m where m.profile_id=auth.uid() and m.is_enabled)
);
drop policy if exists mentor_photo_delete on storage.objects;
create policy mentor_photo_delete on storage.objects for delete to authenticated using (
 bucket_id='mentor-photos' and (storage.foldername(name))[1]=auth.uid()::text
);
drop policy if exists mentor_photo_owner_read on storage.objects;
create policy mentor_photo_owner_read on storage.objects for select to authenticated using (
 bucket_id='mentor-photos' and (storage.foldername(name))[1]=auth.uid()::text
);
commit;
