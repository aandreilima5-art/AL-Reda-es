begin;

-- Independent of migrations 007 and 008. Only migration 006 is required.
alter table public.essay_monitoring_feedback add column if not exists corrected_pdf_path text;
-- The original unnamed check restricted publication to scores or comments.
-- A valid PDF can now be the feedback itself.
do $$
declare c record;
begin
 for c in select conname from pg_catalog.pg_constraint
  where conrelid='public.essay_monitoring_feedback'::regclass and contype='c'
   and pg_catalog.pg_get_constraintdef(oid) like '%published_at IS NOT NULL%'
 loop
  execute format('alter table public.essay_monitoring_feedback drop constraint %I',c.conname);
 end loop;
end $$;
alter table public.essay_monitoring_feedback add constraint monitoring_feedback_published_content
 check(not published or (published_at is not null and (corrected_pdf_path is not null or score is not null or length(btrim(feedback||improvements||next_steps))>0)));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('monitoring-corrections','monitoring-corrections',false,4194304,array['application/pdf'])
 on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

-- Only the professional responsible for this started attendance can upload
-- or modify files. UUID text comparisons avoid casts on untrusted filenames.
create or replace function public.can_manage_monitoring_correction_pdf(object_name text)
returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null
 and object_name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}[.]pdf$'
 and split_part(object_name,'/',1)=auth.uid()::text
 and exists(select 1 from public.monitoring_availability_slots s
  where s.id::text=split_part(object_name,'/',2) and s.created_by=auth.uid()
   and s.status='booked' and s.starts_at<=now() and 'essay'=any(public.pedagogical_scopes(s.booked_by)));
$$;
revoke all on function public.can_manage_monitoring_correction_pdf(text) from public,anon;
grant execute on function public.can_manage_monitoring_correction_pdf(text) to authenticated;

create or replace function public.can_read_monitoring_correction_pdf(object_name text)
returns boolean language sql stable security definer set search_path='' as $$
 select public.can_manage_monitoring_correction_pdf(object_name) or exists(
  select 1 from public.essay_monitoring_feedback f where f.corrected_pdf_path=object_name
   and (public.is_admin() or (f.published and f.student_id=auth.uid())));
$$;
revoke all on function public.can_read_monitoring_correction_pdf(text) from public,anon;
grant execute on function public.can_read_monitoring_correction_pdf(text) to authenticated;

create or replace function public.can_remove_monitoring_correction_pdf(object_name text)
returns boolean language sql stable security definer set search_path='' as $$
 select public.can_manage_monitoring_correction_pdf(object_name) and not exists(
  select 1 from public.essay_monitoring_feedback f where f.corrected_pdf_path=object_name);
$$;
revoke all on function public.can_remove_monitoring_correction_pdf(text) from public,anon;
grant execute on function public.can_remove_monitoring_correction_pdf(text) to authenticated;

drop policy if exists monitoring_correction_pdf_upload on storage.objects;
create policy monitoring_correction_pdf_upload on storage.objects for insert to authenticated
 with check(bucket_id='monitoring-corrections' and public.can_manage_monitoring_correction_pdf(name));
drop policy if exists monitoring_correction_pdf_read on storage.objects;
create policy monitoring_correction_pdf_read on storage.objects for select to authenticated
 using(bucket_id='monitoring-corrections' and public.can_read_monitoring_correction_pdf(name));
drop policy if exists monitoring_correction_pdf_cleanup on storage.objects;
create policy monitoring_correction_pdf_cleanup on storage.objects for delete to authenticated
 using(bucket_id='monitoring-corrections' and public.can_remove_monitoring_correction_pdf(name));

-- Attachment and feedback are changed in the same transaction, after checking
-- the storage object. The previous RPC remains compatible with the live app.
create or replace function public.save_essay_monitoring_report_with_pdf(
 target_booking uuid,target_student uuid,target_observations text,target_improvements text,target_next_steps text,
 target_title text,target_score numeric,target_score_max numeric,target_feedback text,
 target_student_improvements text,target_student_next_steps text,target_publish boolean, target_rubric uuid,target_criteria jsonb,target_pdf_action text,target_pdf_path text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare slot_row public.monitoring_availability_slots%rowtype; result uuid; has_assessment boolean; publish_now boolean;
 snapshot jsonb:='{}'::jsonb; grade_rows jsonb:='[]'::jsonb; criterion jsonb; entry jsonb;
 criterion_id text; grade numeric; maximum numeric; total numeric:=0; max_total numeric:=0;
 all_graded boolean:=true; all_explained boolean:=true; comment_text text; previous_feedback public.essay_monitoring_feedback%rowtype; pdf_path text;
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
 if target_pdf_action='keep' and target_pdf_path is null then
  pdf_path:=previous_feedback.corrected_pdf_path;
 elsif target_pdf_action='remove' and target_pdf_path is null then
  pdf_path:=null;
 elsif target_pdf_action='replace' and target_pdf_path is not null then
  if split_part(target_pdf_path,'/',2)<>target_booking::text
   or not public.can_manage_monitoring_correction_pdf(target_pdf_path)
   or not exists(select 1 from storage.objects o where o.bucket_id='monitoring-corrections' and o.name=target_pdf_path
    and o.metadata->>'mimetype'='application/pdf'
    and case when coalesce(o.metadata->>'size','') ~ '^[0-9]{1,10}$' then (o.metadata->>'size')::bigint between 5 and 4194304 else false end)
  then raise exception 'PDF corrigido inválido ou indisponível.'; end if;
  pdf_path:=target_pdf_path;
 else raise exception 'Operação do PDF inválida.'; end if;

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
 has_assessment:=pdf_path is not null or target_rubric is not null or target_score is not null or length(btrim(coalesce(target_feedback,'')||coalesce(target_student_improvements,'')||coalesce(target_student_next_steps,'')))>0;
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
  insert into public.essay_monitoring_feedback(booking_id,student_id,author_id,title,score,score_max,feedback,improvements,next_steps,published,published_at,rubric_id,rubric_snapshot,criterion_scores,corrected_pdf_path)
  values(target_booking,target_student,auth.uid(),btrim(coalesce(target_title,'')),target_score,target_score_max,
   btrim(coalesce(target_feedback,'')),btrim(coalesce(target_student_improvements,'')),btrim(coalesce(target_student_next_steps,'')),
   publish_now,case when publish_now then now() else null end,target_rubric,snapshot,grade_rows,pdf_path)
  on conflict(booking_id) do update set title=excluded.title,score=excluded.score,score_max=excluded.score_max,
   feedback=excluded.feedback,improvements=excluded.improvements,next_steps=excluded.next_steps,published=excluded.published,
   published_at=case when excluded.published and essay_monitoring_feedback.published then essay_monitoring_feedback.published_at else excluded.published_at end,
   rubric_id=excluded.rubric_id,rubric_snapshot=excluded.rubric_snapshot,criterion_scores=excluded.criterion_scores,corrected_pdf_path=excluded.corrected_pdf_path,updated_at=now();
 end if;
 return jsonb_build_object('report_id',result,'previous_pdf_path',previous_feedback.corrected_pdf_path,'pdf_path',pdf_path);
end; $$;
revoke all on function public.save_essay_monitoring_report_with_pdf(uuid,uuid,text,text,text,text,numeric,numeric,text,text,text,boolean,uuid,jsonb,text,text) from public,anon;
grant execute on function public.save_essay_monitoring_report_with_pdf(uuid,uuid,text,text,text,text,numeric,numeric,text,text,text,boolean,uuid,jsonb,text,text) to authenticated;


commit;
