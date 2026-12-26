-- Administrative packages may publish after exact matching and required data validation.
alter table public.qb_questions drop constraint qb_questions_status_check;
alter table public.qb_questions add constraint qb_questions_status_check check(status in ('pending','published','rejected','archived','suspended'));

create or replace function public.qb_upsert_questions(p_rows jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); x jsonb; q public.qb_questions%rowtype; qid uuid; subj uuid; topic uuid; k text; diff text; v_stem text; opts jsonb; idx integer; ann boolean; src text; sr text; rights text; img text; fp text; saved int:=0; skipped int:=0; n int:=0; year int; prior public.qb_questions%rowtype;
begin
 if not public.qb_staff() then raise exception 'Somente profissionais habilitados podem cadastrar questões.'; end if;
 if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 100 then raise exception 'Envie entre 1 e 100 questões por lote.'; end if;
 for x in select value from jsonb_array_elements(p_rows) loop
  n:=n+1;
  qid:=nullif(x->>'id','')::uuid; subj:=nullif(x->>'subject_id','')::uuid; topic:=nullif(x->>'topic_id','')::uuid;
  k:=x->>'kind';diff:=coalesce(nullif(x->>'difficulty',''),'unknown');v_stem:=btrim(coalesce(x->>'stem',''));opts:=coalesce(x->'options','[]'::jsonb);
  idx:=nullif(x->>'correct_index','')::integer; ann:=coalesce((x->>'annulled')::boolean,false);
  src:=x->>'source_kind';sr:=btrim(coalesce(x->>'source_reference',''));rights:=btrim(coalesce(x->>'rights_note',''));img:=nullif(x->>'media_path','');year:=nullif(x->>'exam_year','')::integer;
  if not exists(select 1 from public.private_lesson_subjects where id=subj and is_active) or (topic is not null and not exists(select 1 from public.qb_topics where id=topic and subject_id=subj)) then raise exception 'Questão %: disciplina ou assunto inválido.',n; end if;
  if k is null or k not in ('multiple','true_false','discursive') or diff not in ('unknown','easy','medium','hard') or length(v_stem) not between 5 and 16000 or jsonb_typeof(opts) is distinct from 'array' then raise exception 'Questão %: enunciado, tipo ou dificuldade inválida.',n; end if;
  if k='true_false' then opts:='["Certo","Errado"]'::jsonb; end if;
  if k='discursive' then opts:='[]';idx:=null; end if;
  if k='multiple' and (jsonb_array_length(opts) not between 2 and 6 or exists(select 1 from jsonb_array_elements(opts) t where jsonb_typeof(t)<>'string' or length(btrim(t#>>'{}')) not between 1 and 5000)) then raise exception 'Questão %: informe de 2 a 6 alternativas válidas.',n; end if;
  if idx is not null and (idx<0 or idx>=jsonb_array_length(opts)) then raise exception 'Questão %: gabarito inválido.',n; end if;
  if src is null or src not in ('original','licensed','authorized') or length(sr) not between 1 and 600 or (src<>'original' and length(rights)<3) or length(rights)>2000 then raise exception 'Questão %: informe a origem e a autorização de reprodução.',n; end if;
  if year is not null and year not between 1900 and 2100 then raise exception 'Questão %: ano inválido.',n; end if;
  if length(coalesce(x->>'explanation',''))>16000 or length(coalesce(x->>'topic_suggestion',''))>140 or length(coalesce(x->>'subtopic_suggestion',''))>140 or length(coalesce(x->>'board',''))>140 or length(coalesce(x->>'exam_name',''))>180 then raise exception 'Questão %: texto muito longo.',n; end if;
  fp:=md5(lower(regexp_replace(v_stem,'[[:space:]]+',' ','g'))||':'||lower(regexp_replace(opts::text,'[[:space:]]+',' ','g')));
  if qid is not null then
   select * into prior from public.qb_questions where id=qid for update;
   if not found or prior.status not in ('pending','rejected','suspended') or (prior.status='suspended' and not coalesce(public.is_admin(),false)) or (not public.is_admin() and prior.author_id is distinct from actor) then raise exception 'Questão %: edição não permitida.',n; end if;
  end if;
  if img is not null and (not exists(select 1 from storage.objects where bucket_id='question-bank-images' and name=img) or (split_part(img,'/',1)<>actor::text and (qid is null or img is distinct from prior.media_path))) then raise exception 'Questão %: imagem inválida.',n; end if;
  if exists(select 1 from public.qb_questions where fingerprint=fp and status<>'archived' and id is distinct from qid) then
   if qid is not null then raise exception 'Questão %: já existe uma questão igual.',n; end if;
   skipped:=skipped+1;continue;
  end if;
  if qid is null then
   insert into public.qb_questions(author_id,subject_id,topic_id,topic_suggestion,subtopic_suggestion,kind,difficulty,stem,options,correct_index,explanation,annulled,board,exam_name,exam_year,source_kind,source_reference,rights_note,media_path,requires_image,fingerprint)
   values(actor,subj,topic,coalesce(x->>'topic_suggestion',''),coalesce(x->>'subtopic_suggestion',''),k,diff,v_stem,opts,idx,coalesce(x->>'explanation',''),ann,coalesce(x->>'board',''),coalesce(x->>'exam_name',''),year,src,sr,rights,img,coalesce((x->>'requires_image')::boolean,false),fp)
   on conflict(fingerprint) where status<>'archived' do nothing returning id into qid;
   if qid is null then skipped:=skipped+1;continue; end if;
  else
   update public.qb_questions set subject_id=subj,topic_id=topic,topic_suggestion=coalesce(x->>'topic_suggestion',''),subtopic_suggestion=coalesce(x->>'subtopic_suggestion',''),kind=k,difficulty=diff,stem=v_stem,options=opts,correct_index=idx,explanation=coalesce(x->>'explanation',''),annulled=ann,board=coalesce(x->>'board',''),exam_name=coalesce(x->>'exam_name',''),exam_year=year,source_kind=src,source_reference=sr,rights_note=rights,media_path=img,requires_image=coalesce((x->>'requires_image')::boolean,false),fingerprint=fp,status=case when prior.status='suspended' then 'suspended' else 'pending' end,updated_at=now(),reviewed_at=case when prior.status='suspended' then prior.reviewed_at end,reviewed_by=case when prior.status='suspended' then prior.reviewed_by end,review_note=case when prior.status='suspended' then prior.review_note else '' end where id=qid;
  end if;
  saved:=saved+1;
 end loop;
 return jsonb_build_object('saved',saved,'duplicates',skipped);
end; $$;

create or replace function public.qb_review(p_id uuid,p_decision text,p_note text default '') returns void language plpgsql security definer set search_path='' as $$
declare q public.qb_questions%rowtype;
begin
 if not coalesce(public.is_admin(),false) or auth.uid() is null then raise exception 'Somente a administração pode publicar.'; end if;
 select * into q from public.qb_questions where id=p_id for update;
 if not found then raise exception 'Questão não encontrada.'; end if;
 if p_decision='published' and q.status in ('pending','suspended') then
  if q.topic_id is null or q.difficulty='unknown' then raise exception 'Classifique assunto e dificuldade antes de publicar.'; end if;
  if not q.annulled and q.kind<>'discursive' and q.correct_index is null then raise exception 'Informe o gabarito antes de publicar.'; end if;
  if not q.annulled and q.kind='discursive' and length(btrim(q.explanation))<3 then raise exception 'Informe a resposta de referência da discursiva.'; end if;
  if q.requires_image and (q.media_path is null or not exists(select 1 from storage.objects where bucket_id='question-bank-images' and name=q.media_path)) then raise exception 'Anexe a imagem necessária.'; end if;
 elsif p_decision='rejected' and q.status='pending' then
  if length(btrim(coalesce(p_note,'')))<3 then raise exception 'Informe o motivo da devolução.'; end if;
 elsif p_decision='suspended' and q.status='published' then
  if length(btrim(coalesce(p_note,'')))<3 then raise exception 'Informe o motivo da suspensão.'; end if;
 elsif p_decision='archived' and q.status in ('published','pending','rejected','suspended') then null;
 else raise exception 'Transição de revisão inválida.';
 end if;
 update public.qb_questions set status=p_decision,review_note=left(coalesce(p_note,''),1000),reviewed_by=auth.uid(),reviewed_at=now(),updated_at=now() where id=p_id;
end; $$;

create or replace function public.qb_report_inbox(p_status text default 'open',p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare admin boolean:=coalesce(public.is_admin(),false); scope uuid[]:=public.qb_monitor_subject_scope(); result jsonb;
begin
 if auth.uid() is null or (not admin and not exists(select 1 from public.interactive_monitor_profiles m where m.profile_id=auth.uid() and m.is_enabled)) then raise exception 'Acesso restrito.'; end if;
 if p_status not in ('open','closed','all') then raise exception 'Filtro inválido.'; end if;
 with visible as (
  select r.id,r.question_id,r.reason,r.description,r.status,r.monitor_note,r.admin_note,r.created_at,r.reviewed_at,r.closed_at,
   case when admin then p.full_name else null end reporter_name,
   d.name subject_name,q.status question_status,q.stem,q.options,q.correct_index,q.kind,q.annulled,q.source_reference,q.media_path,
   (select count(*) from public.interactive_monitor_subjects ms join public.interactive_monitor_profiles mp on mp.profile_id=ms.monitor_id and mp.is_enabled where ms.subject_id=q.subject_id) monitor_count
  from public.qb_question_reports r join public.qb_questions q on q.id=r.question_id
  join public.private_lesson_subjects d on d.id=q.subject_id left join public.profiles p on p.id=r.reporter_id
  where admin or q.subject_id=any(scope)
 ), page as (
  select * from visible where p_status='all' or (p_status='open' and status in ('pending','reviewed')) or (p_status='closed' and status in ('resolved','dismissed'))
  order by created_at desc,id limit 31 offset greatest(0,least(100000,coalesce(p_offset,0)))
 )
 select jsonb_build_object('open_count',(select count(*) from visible where status in ('pending','reviewed')),'rows',coalesce((select jsonb_agg(to_jsonb(page) order by created_at desc,id) from page),'[]'::jsonb)) into result;
 return result;
end; $$;

create function public.qb_publish_verified_zip(p_rows jsonb) returns integer
language plpgsql security definer set search_path='' as $$
declare x jsonb; q public.qb_questions%rowtype; n int:=0;
begin
 if auth.uid() is null or not coalesce(public.is_admin(),false) then raise exception 'Acesso administrativo necessário.'; end if;
 if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 10 then raise exception 'Lote inválido.'; end if;
 for x in select value from jsonb_array_elements(p_rows) loop
  if (select count(*) from public.qb_questions where source_reference=x->>'source_reference')>1 then raise exception 'Referência ambígua: %',x->>'source_reference'; end if;
  select * into q from public.qb_questions where source_reference=x->>'source_reference' for update;
  if not found then continue; end if; -- Duplicate fingerprint under a different reference: never publish it.
  if q.status<>'pending' then continue; end if; -- Never reactivate suspended, archived or rejected items.
  if q.subject_id::text is distinct from x->>'subject_id' or q.stem is distinct from btrim(x->>'stem')
   or q.options is distinct from x->'options' or q.correct_index is distinct from (x->>'correct_index')::int
   or q.board is distinct from x->>'board' or q.exam_name is distinct from x->>'exam_name' or q.exam_year is distinct from (x->>'exam_year')::int
   or q.kind<>'multiple' or q.annulled or q.correct_index is null or jsonb_array_length(q.options)<>5
   or q.requires_image is distinct from (x->>'requires_image')::boolean or q.media_path is distinct from nullif(x->>'media_path','')
   or q.source_kind not in ('authorized','licensed') or length(btrim(q.rights_note))<3
   or length(btrim(q.explanation))<3 or not exists(select 1 from public.qb_topics t where t.id=q.topic_id and t.subject_id=q.subject_id and length(btrim(t.name))>0 and length(btrim(t.subtopic))>0)
  then raise exception 'Dados divergentes ou incompletos: %',q.source_reference; end if;
  perform public.qb_review(q.id,'published','Publicação direta de pacote administrativo conferido.');
  n:=n+1;
 end loop;
 return n;
end; $$;
revoke all on function public.qb_publish_verified_zip(jsonb) from public,anon,authenticated;
grant execute on function public.qb_publish_verified_zip(jsonb) to authenticated;
