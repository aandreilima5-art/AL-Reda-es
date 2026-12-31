begin;
-- Financial calculations run as service_role, not the postgres migration owner.
grant select on public.mentorship_enrollments,public.monitoring_availability_slots,public.pedagogical_notes,
 public.student_general_questions,public.interactive_monitoring_questions,public.interactive_monitoring_sessions,
 public.accompaniment_bookings,public.simulado_sheet_requests to service_role;

alter table public.student_general_questions add column if not exists topic_id uuid references public.qb_topics(id) on delete set null;
alter table public.interactive_monitoring_questions add column if not exists topic_id uuid references public.qb_topics(id) on delete set null,
 add column if not exists topic_label text;

create table if not exists public.monitoring_message_media (
 id uuid primary key default gen_random_uuid(),
 kind text not null check(kind in ('general','interactive','simulado')),
 record_id uuid not null, side text not null check(side in ('question','answer')),
 path text not null unique, name text not null check(length(name) between 1 and 180),
 mime text not null, created_at timestamptz not null default now()
);
create index if not exists monitoring_message_media_record on public.monitoring_message_media(kind,record_id,side);
alter table public.monitoring_message_media enable row level security;
revoke all on public.monitoring_message_media from public,anon,authenticated;
grant select on public.monitoring_message_media to authenticated;
grant select,insert,delete on public.monitoring_message_media to service_role;

create or replace function public.can_read_monitoring_media(p_kind text,p_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and (
  public.is_admin() or
  case p_kind
   when 'general' then exists(select 1 from public.student_general_questions q where q.id=p_id and
     (q.student_id=auth.uid() or public.can_monitor_general_question(q.subject_id) or (q.answered_by=auth.uid() and exists(select 1 from public.interactive_monitor_profiles m where m.profile_id=auth.uid() and m.is_enabled))))
   when 'interactive' then exists(select 1 from public.interactive_monitoring_questions q join public.interactive_monitoring_sessions s on s.id=q.session_id where q.id=p_id and (q.student_id=auth.uid() or s.created_by=auth.uid()))
   when 'simulado' then exists(select 1 from public.simulado_sheet_requests r where r.id=p_id and (r.student_id=auth.uid() or public.can_manage_simulado_exams()))
   else false end);
$$;
revoke all on function public.can_read_monitoring_media(text,uuid) from public,anon;
grant execute on function public.can_read_monitoring_media(text,uuid) to authenticated;
create policy monitoring_media_records_read on public.monitoring_message_media for select to authenticated
 using(public.can_read_monitoring_media(kind,record_id));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('monitoring-media','monitoring-media',false,10485760,array['application/pdf','image/jpeg','image/png','image/webp','audio/webm','audio/ogg','audio/mp4','audio/mpeg','audio/wav','audio/x-wav','audio/aac','audio/m4a','audio/x-m4a'])
 on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
create policy monitoring_media_upload on storage.objects for insert to authenticated with check(
 bucket_id='monitoring-media' and split_part(name,'/',1)=auth.uid()::text
 and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}[.](pdf|jpg|png|webp|webm|ogg|m4a|mp3|wav|aac)$');
create policy monitoring_media_read on storage.objects for select to authenticated using(
 bucket_id='monitoring-media' and (split_part(name,'/',1)=auth.uid()::text or exists(select 1 from public.monitoring_message_media m where m.path=storage.objects.name)));
create policy monitoring_media_cleanup on storage.objects for delete to authenticated using(
 bucket_id='monitoring-media' and split_part(name,'/',1)=auth.uid()::text
 and not exists(select 1 from public.monitoring_message_media m where m.path=storage.objects.name));

-- Only called inside authorized transactions. A file uploaded by somebody else can never be attached.
create or replace function public.attach_monitoring_media(p_kind text,p_id uuid,p_side text,p_media jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare m jsonb; p text; n text; mt text; sz text;
begin
 if p_media is null or jsonb_typeof(p_media)<>'array' or jsonb_array_length(p_media)>2 then raise exception 'Anexos inválidos'; end if;
 for m in select value from jsonb_array_elements(p_media) loop
  p:=m->>'path'; n:=left(btrim(m->>'name'),180);
  if auth.uid() is null or p is null or split_part(p,'/',1)<>auth.uid()::text or n is null or n='' then raise exception 'Anexo inválido'; end if;
  select o.metadata->>'mimetype',o.metadata->>'size' into mt,sz from storage.objects o where o.bucket_id='monitoring-media' and o.name=p for share;
  if not found or mt is null or mt not in ('application/pdf','image/jpeg','image/png','image/webp','audio/webm','audio/ogg','audio/mp4','audio/mpeg','audio/wav','audio/x-wav','audio/aac','audio/m4a','audio/x-m4a') or sz is null or sz!~'^[0-9]+$' or sz::numeric not between 1 and 10485760 then raise exception 'Arquivo indisponível ou inválido'; end if;
  insert into public.monitoring_message_media(kind,record_id,side,path,name,mime) values(p_kind,p_id,p_side,p,n,mt);
 end loop;
end; $$;
revoke all on function public.attach_monitoring_media(text,uuid,text,jsonb) from public,anon,authenticated;

create or replace function public.monitoring_topic_suggestions(p_subject uuid,p_search text)
returns table(id uuid,label text) language sql stable security definer set search_path='' as $$
 select t.id,t.name||case when nullif(t.subtopic,'') is null then '' else ' · '||t.subtopic end
 from public.qb_topics t join public.private_lesson_subjects s on s.id=t.subject_id
 where auth.uid() is not null and s.is_active and t.subject_id=p_subject
 and length(btrim(coalesce(p_search,''))) between 1 and 140
 and translate(lower(t.name||' '||coalesce(t.subtopic,'')),'áàâãäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc') like '%'||translate(lower(btrim(p_search)),'áàâãäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc')||'%'
 order by t.name,t.subtopic,t.id limit 8;
$$;
revoke all on function public.monitoring_topic_suggestions(uuid,text) from public,anon;
grant execute on function public.monitoring_topic_suggestions(uuid,text) to authenticated;

create or replace function public.monitoring_topic_label(p_subject uuid,p_topic uuid,p_label text)
returns text language plpgsql stable security definer set search_path='' as $$
declare l text;
begin
 if p_topic is null then return left(nullif(btrim(p_label),''),140); end if;
 select t.name||case when nullif(t.subtopic,'') is null then '' else ' · '||t.subtopic end into l from public.qb_topics t where t.id=p_topic and t.subject_id=p_subject;
 if not found then raise exception 'Assunto não pertence à disciplina'; end if;
 return left(l,140);
end; $$;
revoke all on function public.monitoring_topic_label(uuid,uuid,text) from public,anon,authenticated;

create or replace function public.submit_general_question_media(p_subject uuid,p_topic uuid,p_title text,p_question text,p_media jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare r uuid; l text; body text:=btrim(coalesce(p_question,''));
begin
 l:=coalesce(public.monitoring_topic_label(p_subject,p_topic,p_title),'Assunto não informado');
 if length(body)<10 and jsonb_array_length(p_media)>0 then body:=coalesce(nullif(body,''),'Dúvida em áudio ou anexo.'); if length(body)<10 then body:=body||' (anexo)'; end if; end if;
 r:=public.submit_general_question(p_subject,l,body);
 update public.student_general_questions set topic_id=p_topic where id=r;
 perform public.attach_monitoring_media('general',r,'question',p_media);
 return r;
end; $$;
create or replace function public.submit_interactive_question_media(p_session uuid,p_topic uuid,p_label text,p_question text,p_media jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare r uuid; sub uuid; l text; body text:=btrim(coalesce(p_question,''));
begin
 select subject_id into sub from public.interactive_monitoring_sessions where id=p_session;
 l:=public.monitoring_topic_label(sub,p_topic,p_label);
 if length(body)<5 and jsonb_array_length(p_media)>0 then body:=coalesce(nullif(body,''),'Dúvida em áudio ou anexo.'); if length(body)<5 then body:=body||' (anexo)'; end if; end if;
 r:=public.submit_interactive_monitoring_question(p_session,body);
 update public.interactive_monitoring_questions set topic_id=p_topic,topic_label=l where id=r;
 perform public.attach_monitoring_media('interactive',r,'question',p_media);
 return r;
end; $$;
create or replace function public.answer_monitoring_question_media(p_kind text,p_id uuid,p_answer text,p_media jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare r uuid; body text:=btrim(coalesce(p_answer,''));
begin
 if length(body)<2 and jsonb_array_length(p_media)>0 then body:=coalesce(nullif(body,''),'Resposta em áudio ou anexo.'); if length(body)<2 then body:=body||' (anexo)'; end if; end if;
 if length(body)<2 then raise exception 'Escreva ou anexe uma resposta'; end if;
 if p_kind='general' then r:=public.answer_general_question(p_id,body);
 elsif p_kind='interactive' then
  if length(body)>4000 then raise exception 'Resposta muito longa'; end if;
  update public.interactive_monitoring_questions q set answer=body,status='answered',answered_at=now(),updated_at=now()
   where q.id=p_id and q.status='pending' and exists(select 1 from public.interactive_monitoring_sessions s where s.id=q.session_id and s.created_by=auth.uid())
   and (exists(select 1 from public.interactive_monitor_profiles m where m.profile_id=auth.uid() and m.is_enabled) or exists(select 1 from public.corrector_profiles c join public.profiles p on p.id=c.profile_id where c.profile_id=auth.uid() and p.role='corrector'))
   returning q.id into r;
  if r is null then raise exception 'Pergunta indisponível'; end if;
 else raise exception 'Tipo inválido'; end if;
 perform public.attach_monitoring_media(p_kind,r,'answer',p_media);
 return r;
end; $$;
revoke all on function public.submit_general_question_media(uuid,uuid,text,text,jsonb),public.submit_interactive_question_media(uuid,uuid,text,text,jsonb),public.answer_monitoring_question_media(text,uuid,text,jsonb) from public,anon;
grant execute on function public.submit_general_question_media(uuid,uuid,text,text,jsonb),public.submit_interactive_question_media(uuid,uuid,text,text,jsonb),public.answer_monitoring_question_media(text,uuid,text,jsonb) to authenticated;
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
    coalesce(q.topic_id::text,nullif(btrim(regexp_replace(translate(lower(btrim(q.title)),
      'áàâãäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc'),'[^[:alnum:]]+',' ','g')),''),lower(btrim(q.title))) topic_key
  from public.student_general_questions q where q.subject_id=any(selected) and q.created_at>=now()-make_interval(days=>p_days)
  union all
  select s.subject_id,d.name,coalesce(q.topic_label,'Assunto não informado'),q.status,q.student_id,
    coalesce(q.topic_id::text,nullif(btrim(regexp_replace(translate(lower(btrim(q.topic_label)),
     'áàâãäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc'),'[^[:alnum:]]+',' ','g')),''),'sem assunto')
  from public.interactive_monitoring_questions q join public.interactive_monitoring_sessions s on s.id=q.session_id
  join public.private_lesson_subjects d on d.id=s.subject_id
  where s.subject_id=any(selected) and q.created_at>=now()-make_interval(days=>p_days)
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

-- Personalized feedback is saved with the review in one transaction.
create or replace function public.review_simulado_sheet_media(p_request uuid,p_answers jsonb,p_feedback text,p_media jsonb,p_return boolean)
returns uuid language plpgsql security definer set search_path='' as $$
declare r uuid; a uuid:=auth.uid(); note text:=left(btrim(coalesce(p_feedback,'')),2000);
begin
 if a is null or not coalesce(public.can_manage_simulado_exams(),false) then raise exception 'Sem autorização'; end if;
 if note='' and jsonb_array_length(p_media)=0 then raise exception 'Inclua uma orientação escrita ou em áudio'; end if;
 if p_return then
  update public.simulado_sheet_requests set status='returned',feedback=note,reviewed_at=now(),reviewed_by=a where id=p_request and status='pending' returning id into r;
  if r is null then raise exception 'Cartão indisponível'; end if;
 else
  r:=public.simulado_complete_sheet(p_request,a,p_answers,note);
 end if;
 perform public.attach_monitoring_media('simulado',p_request,'answer',p_media);
 return r;
end; $$;
revoke all on function public.review_simulado_sheet_media(uuid,jsonb,text,jsonb,boolean) from public,anon;
grant execute on function public.review_simulado_sheet_media(uuid,jsonb,text,jsonb,boolean) to authenticated;
commit;
