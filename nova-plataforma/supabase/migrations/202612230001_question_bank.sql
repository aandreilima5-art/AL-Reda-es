begin;

-- One bank, using the existing platform's subject catalog. No credit wallet changes.
create function public.qb_staff() returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and (public.is_admin() or
 exists(select 1 from public.corrector_profiles where profile_id=auth.uid() and is_enabled) or
 exists(select 1 from public.mentor_profiles where profile_id=auth.uid() and is_enabled) or
 exists(select 1 from public.accompaniment_monitor_profiles where profile_id=auth.uid() and is_enabled) or
 exists(select 1 from public.interactive_monitor_profiles where profile_id=auth.uid() and is_enabled) or
 exists(select 1 from public.private_teacher_profiles where profile_id=auth.uid() and is_enabled) or
 exists(select 1 from public.course_instructors where instructor_id=auth.uid() and active));
$$;
create function public.qb_access() returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and (public.qb_staff() or exists(select 1 from public.profiles where id=auth.uid() and role='student'));
$$;
create function public.qb_can_follow(target uuid) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and (auth.uid()=target and public.qb_access() or public.is_admin() or public.pedagogical_scopes(target) && array['mentorship','simulado','interactive','lesson']);
$$;

create table public.qb_topics (
 id uuid primary key default gen_random_uuid(),subject_id uuid not null references public.private_lesson_subjects(id) on delete restrict,
 name text not null check(length(btrim(name)) between 1 and 140),subtopic text not null default '' check(length(subtopic)<=140),
 created_at timestamptz not null default now()
);
create unique index qb_topic_unique on public.qb_topics(subject_id,lower(btrim(name)),lower(btrim(subtopic)));

create table public.qb_questions (
 id uuid primary key default gen_random_uuid(), author_id uuid references public.profiles(id) on delete set null,
 subject_id uuid not null references public.private_lesson_subjects(id) on delete restrict,
 topic_id uuid references public.qb_topics(id) on delete restrict, topic_suggestion text not null default '', subtopic_suggestion text not null default '',
 kind text not null check(kind in ('multiple','true_false','discursive')), difficulty text not null check(difficulty in ('unknown','easy','medium','hard')),
 stem text not null check(length(btrim(stem)) between 5 and 16000), options jsonb not null default '[]' check(jsonb_typeof(options)='array'),
 correct_index integer, explanation text not null default '', annulled boolean not null default false,
 board text not null default '', exam_name text not null default '', exam_year int check(exam_year is null or exam_year between 1900 and 2100),
 source_kind text not null check(source_kind in ('original','licensed','authorized')),source_reference text not null check(length(btrim(source_reference)) between 1 and 600),rights_note text not null default '',
 media_path text, requires_image boolean not null default false,
 status text not null default 'pending' check(status in ('pending','published','rejected','archived')), review_note text not null default '',
 fingerprint text not null, reviewed_by uuid references public.profiles(id) on delete set null, reviewed_at timestamptz,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create unique index qb_live_fingerprint on public.qb_questions(fingerprint) where status<>'archived';
create index qb_published_subject on public.qb_questions(subject_id,topic_id,difficulty,created_at desc) where status='published';
create index qb_question_author on public.qb_questions(author_id,status,created_at desc);

create table public.qb_exams (
 id uuid primary key default gen_random_uuid(), title text not null check(length(btrim(title)) between 1 and 180),
 kind text not null check(kind in ('previous','official','assignment')), board text not null default '',exam_year int check(exam_year is null or exam_year between 1900 and 2100),
 question_ids uuid[] not null check(cardinality(question_ids) between 1 and 200), created_by uuid references public.profiles(id) on delete set null,
 target_student uuid references public.profiles(id) on delete cascade, due_day date, created_at timestamptz not null default now(),
 check((kind='assignment')=(target_student is not null))
);
create table public.qb_runs (
 id uuid primary key default gen_random_uuid(),user_id uuid not null references public.profiles(id) on delete cascade,
 exam_id uuid references public.qb_exams(id) on delete set null,title text not null,
 snapshot jsonb not null check(jsonb_typeof(snapshot)='array'),status text not null default 'open' check(status in ('open','finished')),
 result jsonb,created_at timestamptz not null default now(),finished_at timestamptz
);
create index qb_runs_user_idx on public.qb_runs(user_id,created_at desc);
create table public.qb_attempts (
 id bigint generated always as identity primary key,user_id uuid not null references public.profiles(id) on delete cascade,
 question_id uuid not null references public.qb_questions(id) on delete restrict,run_id uuid references public.qb_runs(id) on delete cascade,
 response text not null, outcome text not null check(outcome in ('correct','wrong','blank','discursive','annulled')),
 created_at timestamptz not null default now(),unique(run_id,question_id)
);
create index qb_attempts_latest on public.qb_attempts(user_id,question_id,id desc);
create table public.qb_favorites(user_id uuid not null references public.profiles(id) on delete cascade,question_id uuid not null references public.qb_questions(id) on delete cascade,primary key(user_id,question_id));

-- All reads and writes use restricted RPCs. In particular, neither the question
-- table nor the run snapshot containing gabaritos is accessible via PostgREST.
alter table public.qb_topics enable row level security;
alter table public.qb_questions enable row level security;
alter table public.qb_exams enable row level security;
alter table public.qb_runs enable row level security;
alter table public.qb_attempts enable row level security;
alter table public.qb_favorites enable row level security;
revoke all on public.qb_topics,public.qb_questions,public.qb_exams,public.qb_runs,public.qb_attempts,public.qb_favorites from public,anon,authenticated;

-- Private image storage. Students read only a published question's image
-- or an image in their own already-created simulation snapshot.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('question-bank-images','question-bank-images',false,2097152,array['image/png','image/jpeg','image/webp'])
on conflict(id) do nothing;
create function public.qb_image_read(target_path text) returns boolean language sql stable security definer set search_path='' as $$
 select public.qb_access() and (
  public.is_admin() or (public.qb_staff() and split_part(target_path,'/',1)=auth.uid()::text)
  or exists(select 1 from public.qb_questions q where q.media_path=target_path and q.status='published')
  or exists(select 1 from public.qb_runs r cross join lateral jsonb_array_elements(r.snapshot) j where r.user_id=auth.uid() and j->>'media_path'=target_path)
 );
$$;
create policy qb_image_select on storage.objects for select to authenticated using(bucket_id='question-bank-images' and public.qb_image_read(name));
create policy qb_image_insert on storage.objects for insert to authenticated with check(bucket_id='question-bank-images' and public.qb_staff() and (storage.foldername(name))[1]=auth.uid()::text);

create function public.qb_catalog() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not public.qb_access() then raise exception 'Acesso exclusivo de alunos e profissionais.'; end if;
 return jsonb_build_object(
 'subjects',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name) order by s.name) from public.private_lesson_subjects s where s.is_active),'[]'::jsonb),
 'topics',coalesce((select jsonb_agg(to_jsonb(t) order by t.name,t.subtopic) from public.qb_topics t join public.private_lesson_subjects s on s.id=t.subject_id where s.is_active),'[]'::jsonb),
 'staff',public.qb_staff(),'admin',public.is_admin());
end; $$;

create function public.qb_add_topic(p_subject uuid,p_name text,p_subtopic text default '') returns uuid language plpgsql security definer set search_path='' as $$
declare result uuid;
begin
 if not public.is_admin() then raise exception 'Somente a administração gerencia a classificação.'; end if;
 if not exists(select 1 from public.private_lesson_subjects where id=p_subject and is_active) or length(btrim(coalesce(p_name,''))) not between 1 and 140 or length(coalesce(p_subtopic,''))>140 then raise exception 'Confira a disciplina e o assunto.'; end if;
 insert into public.qb_topics(subject_id,name,subtopic) values(p_subject,btrim(p_name),btrim(coalesce(p_subtopic,''))) on conflict do nothing returning id into result;
 if result is null then select id into result from public.qb_topics where subject_id=p_subject and lower(name)=lower(btrim(p_name)) and lower(subtopic)=lower(btrim(coalesce(p_subtopic,''))); end if;
 return result;
end; $$;

-- The same validator is used by manual edit, CSV and AI extraction.
create function public.qb_upsert_questions(p_rows jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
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
   if not found or prior.status not in ('pending','rejected') or (not public.is_admin() and prior.author_id is distinct from actor) then raise exception 'Questão %: edição não permitida.',n; end if;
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
   update public.qb_questions set subject_id=subj,topic_id=topic,topic_suggestion=coalesce(x->>'topic_suggestion',''),subtopic_suggestion=coalesce(x->>'subtopic_suggestion',''),kind=k,difficulty=diff,stem=v_stem,options=opts,correct_index=idx,explanation=coalesce(x->>'explanation',''),annulled=ann,board=coalesce(x->>'board',''),exam_name=coalesce(x->>'exam_name',''),exam_year=year,source_kind=src,source_reference=sr,rights_note=rights,media_path=img,requires_image=coalesce((x->>'requires_image')::boolean,false),fingerprint=fp,status='pending',updated_at=now(),reviewed_at=null,reviewed_by=null,review_note='' where id=qid;
  end if;
  saved:=saved+1;
 end loop;
 return jsonb_build_object('saved',saved,'duplicates',skipped);
end; $$;

create function public.qb_review(p_id uuid,p_decision text,p_note text default '') returns void language plpgsql security definer set search_path='' as $$
declare q public.qb_questions%rowtype;
begin
 if not public.is_admin() then raise exception 'Somente a administração pode publicar.'; end if;
 select * into q from public.qb_questions where id=p_id for update;
 if not found then raise exception 'Questão não encontrada.'; end if;
 if p_decision='published' and q.status='pending' then
  if q.topic_id is null or q.difficulty='unknown' then raise exception 'Classifique assunto e dificuldade antes de publicar.'; end if;
  if not q.annulled and q.kind<>'discursive' and q.correct_index is null then raise exception 'Informe o gabarito antes de publicar.'; end if;
  if not q.annulled and q.kind='discursive' and length(btrim(q.explanation))<3 then raise exception 'Informe a resposta de referência da discursiva.'; end if;
  if q.requires_image and q.media_path is null then raise exception 'Anexe a imagem necessária.'; end if;
 elsif p_decision='rejected' and q.status='pending' then
  if length(btrim(coalesce(p_note,'')))<3 then raise exception 'Informe o motivo da devolução.'; end if;
 elsif p_decision='archived' and q.status in ('published','pending','rejected') then null;
 else raise exception 'Transição de revisão inválida.';
 end if;
 update public.qb_questions set status=p_decision,review_note=left(coalesce(p_note,''),1000),reviewed_by=auth.uid(),reviewed_at=now(),updated_at=now() where id=p_id;
end; $$;

create function public.qb_staff_questions(p_status text default 'pending',p_search text default '',p_offset int default 0) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not public.qb_staff() then raise exception 'Acesso restrito aos profissionais.'; end if;
 return coalesce((select jsonb_agg(to_jsonb(z) order by z.created_at desc) from (
 select q.*,s.name as subject_name,t.name as topic_name,t.subtopic
 from public.qb_questions q join public.private_lesson_subjects s on s.id=q.subject_id left join public.qb_topics t on t.id=q.topic_id
 where (public.is_admin() or q.author_id=auth.uid() or q.status='published') and (p_status='all' or q.status=p_status)
 and (coalesce(p_search,'')='' or q.stem ilike '%'||left(p_search,120)||'%' or q.exam_name ilike '%'||left(p_search,120)||'%')
 order by q.created_at desc,q.id limit 31 offset greatest(coalesce(p_offset,0),0)
 ) z),'[]'::jsonb);
end; $$;

-- Public projection explicitly omits answers, explanations and review metadata.
create function public.qb_public(q public.qb_questions) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',q.id,'stem',q.stem,'kind',q.kind,'options',q.options,'difficulty',q.difficulty,'annulled',q.annulled,'media_path',q.media_path,'board',q.board,'exam_name',q.exam_name,'exam_year',q.exam_year,'source_reference',q.source_reference,'subject_id',q.subject_id,'topic_id',q.topic_id);
$$;

create function public.qb_matches(q public.qb_questions,p_filters jsonb) returns boolean language sql stable set search_path='' as $$
 select q.status='published' and
 (coalesce(p_filters->>'subject','')='' or q.subject_id::text=p_filters->>'subject') and
 (coalesce(p_filters->>'topic','')='' or q.topic_id::text=p_filters->>'topic') and
 (coalesce(p_filters->>'difficulty','')='' or q.difficulty=p_filters->>'difficulty') and
 (coalesce(p_filters->>'board','')='' or q.board ilike '%'||left(p_filters->>'board',100)||'%') and
 (coalesce(p_filters->>'exam','')='' or q.exam_name ilike '%'||left(p_filters->>'exam',140)||'%') and
 (coalesce(p_filters->>'year','')='' or q.exam_year::text=p_filters->>'year') and
 (coalesce(p_filters->>'search','')='' or q.stem ilike '%'||left(p_filters->>'search',140)||'%') and
 (coalesce(p_filters->>'kind','')='' or q.kind=p_filters->>'kind');
$$;
create function public.qb_questions_page(p_filters jsonb default '{}'::jsonb,p_offset int default 0) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if not public.qb_access() then raise exception 'Acesso exclusivo de alunos e profissionais.'; end if;
 select coalesce(jsonb_agg(entry order by created_at desc,id),'[]'::jsonb) into result from (
 select q.created_at,q.id,public.qb_public(q)||jsonb_build_object('subject_name',s.name,'topic_name',t.name,'subtopic',t.subtopic,'favorite',exists(select 1 from public.qb_favorites f where f.user_id=auth.uid() and f.question_id=q.id),'last_outcome',a.outcome) entry
 from public.qb_questions q join public.private_lesson_subjects s on s.id=q.subject_id left join public.qb_topics t on t.id=q.topic_id
 left join lateral(select outcome from public.qb_attempts a where a.user_id=auth.uid() and a.question_id=q.id and a.outcome<>'blank' order by a.id desc limit 1) a on true
 where public.qb_matches(q,p_filters) and (
  coalesce(p_filters->>'mode','') in ('','all') or p_filters->>'mode'='new' and a.outcome is null or p_filters->>'mode'='wrong' and a.outcome='wrong'
  or p_filters->>'mode'='correct' and a.outcome='correct' or p_filters->>'mode'='favorite' and exists(select 1 from public.qb_favorites f where f.user_id=auth.uid() and f.question_id=q.id))
 order by q.created_at desc,q.id limit 21 offset greatest(0,coalesce(p_offset,0))
 ) z;
 return result;
end; $$;

create function public.qb_outcome(q jsonb,p_response text) returns text language plpgsql immutable set search_path='' as $$
begin
 if coalesce((q->>'annulled')::boolean,false) then return 'annulled'; end if;
 if btrim(coalesce(p_response,''))='' then return 'blank'; end if;
 if q->>'kind'='discursive' then return 'discursive'; end if;
 if p_response !~ '^[0-5]$' or p_response::int>=jsonb_array_length(q->'options') then raise exception 'Alternativa inválida.'; end if;
 return case when p_response::int=(q->>'correct_index')::int then 'correct' else 'wrong' end;
end; $$;

create function public.qb_answer(p_id uuid,p_response text) returns jsonb language plpgsql security definer set search_path='' as $$
declare q public.qb_questions%rowtype; outcome text;
begin
 if not public.qb_access() then raise exception 'Acesso negado.'; end if;
 select * into q from public.qb_questions where id=p_id and status='published';
 if not found or length(coalesce(p_response,''))>10000 or btrim(coalesce(p_response,''))='' then raise exception 'Questão ou resposta inválida.'; end if;
 outcome:=public.qb_outcome(to_jsonb(q),p_response);
 insert into public.qb_attempts(user_id,question_id,response,outcome) values(auth.uid(),q.id,p_response,outcome);
 return jsonb_build_object('outcome',outcome,'correct_index',q.correct_index,'explanation',q.explanation);
end; $$;

create function public.qb_favorite(p_id uuid,p_favorite boolean) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.qb_access() or not exists(select 1 from public.qb_questions where id=p_id and status='published') then raise exception 'Questão indisponível.'; end if;
 if p_favorite then insert into public.qb_favorites values(auth.uid(),p_id) on conflict do nothing;
 else delete from public.qb_favorites where user_id=auth.uid() and question_id=p_id; end if;
end; $$;

create function public.qb_create_exam(p_title text,p_kind text,p_ids uuid[],p_board text default '',p_year int default null,p_student uuid default null,p_due date default null) returns uuid language plpgsql security definer set search_path='' as $$
declare result uuid;
begin
 if not public.qb_staff() or p_kind is null or p_kind not in ('previous','official','assignment') then raise exception 'Acesso negado.'; end if;
 if p_kind='assignment' then
  if p_student is null or not exists(select 1 from public.profiles where id=p_student and role='student') or not (public.is_admin() or 'mentorship'=any(public.pedagogical_scopes(p_student))) then raise exception 'Selecione um mentorado vinculado.'; end if;
 elsif not public.is_admin() or p_student is not null then raise exception 'Somente a administração publica provas e simulados oficiais.'; end if;
 if cardinality(p_ids) is null or cardinality(p_ids) not between 1 and 200 or (select count(distinct id) from unnest(p_ids) id)<>cardinality(p_ids) or (select count(*) from public.qb_questions where id=any(p_ids) and status='published')<>cardinality(p_ids) then raise exception 'Escolha questões publicadas e sem duplicatas.'; end if;
 insert into public.qb_exams(title,kind,question_ids,board,exam_year,created_by,target_student,due_day) values(btrim(p_title),p_kind,p_ids,left(coalesce(p_board,''),140),p_year,auth.uid(),p_student,p_due) returning id into result;
 return result;
end; $$;
create function public.qb_list_exams(p_student uuid default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare target uuid:=coalesce(p_student,auth.uid());
begin
 if not public.qb_access() or (target<>auth.uid() and not public.qb_can_follow(target)) then raise exception 'Acesso negado.'; end if;
 return coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (
 select e.id,e.title,e.kind,e.board,e.exam_year,e.due_day,e.created_at,cardinality(e.question_ids) as question_count,
 (select max(r.finished_at) from public.qb_runs r where r.exam_id=e.id and r.user_id=target and r.status='finished') as completed_at
 from public.qb_exams e where e.target_student=target or (target=auth.uid() and e.target_student is null) order by e.created_at desc limit 150
 )x),'[]'::jsonb);
end; $$;

create function public.qb_start_run(p_exam uuid default null,p_filters jsonb default '{}'::jsonb,p_count int default 20) returns uuid language plpgsql security definer set search_path='' as $$
declare sid uuid; title text; snaps jsonb; ex public.qb_exams%rowtype;
begin
 if not public.qb_access() then raise exception 'Acesso negado.'; end if;
 if p_exam is not null then
  select * into ex from public.qb_exams where id=p_exam and (target_student is null or target_student=auth.uid());
  if not found then raise exception 'Prova indisponível.'; end if;
  select jsonb_agg(public.qb_public(q)||jsonb_build_object('correct_index',q.correct_index,'explanation',q.explanation) order by i.ord) into snaps
  from unnest(ex.question_ids) with ordinality i(id,ord) join public.qb_questions q on q.id=i.id where q.status='published';
  if coalesce(jsonb_array_length(snaps),0)<>cardinality(ex.question_ids) then raise exception 'Esta prova contém questão arquivada. Solicite a atualização à equipe.'; end if;
  title:=ex.title;
 else
  if p_count is null or p_count not between 1 and 100 then raise exception 'Escolha de 1 a 100 questões.'; end if;
  select jsonb_agg(entry order by ord) into snaps from (
   select public.qb_public(q)||jsonb_build_object('correct_index',q.correct_index,'explanation',q.explanation) entry,random() ord from public.qb_questions q where public.qb_matches(q,p_filters) order by ord limit p_count
  )z;
  title:='Simulado personalizado';
 end if;
 if coalesce(jsonb_array_length(snaps),0)=0 then raise exception 'Nenhuma questão publicada corresponde à seleção.'; end if;
 insert into public.qb_runs(user_id,exam_id,title,snapshot) values(auth.uid(),p_exam,title,snaps) returning id into sid;
 return sid;
end; $$;
create function public.qb_get_run(p_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare r public.qb_runs%rowtype;
begin
 if not public.qb_access() then raise exception 'Acesso negado.'; end if;
 select * into r from public.qb_runs where id=p_id and user_id=auth.uid();
 if not found then raise exception 'Simulado não encontrado.'; end if;
 return jsonb_build_object('id',r.id,'title',r.title,'status',r.status,'questions',(select jsonb_agg(case when r.status='finished' then x else x-'correct_index'-'explanation' end order by n) from jsonb_array_elements(r.snapshot) with ordinality t(x,n)), 'result',case when r.status='finished' then r.result else null end);
end; $$;
create function public.qb_finish_run(p_id uuid,p_answers jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.qb_runs%rowtype; q jsonb; answer text; outcome text; rows jsonb:='[]'; v_result jsonb;
begin
 if not public.qb_access() or jsonb_typeof(p_answers) is distinct from 'object' or pg_column_size(p_answers)>2000000 then raise exception 'Respostas inválidas.'; end if;
 select * into r from public.qb_runs where id=p_id and user_id=auth.uid() for update;
 if not found then raise exception 'Simulado não encontrado.'; end if;
 if r.status='finished' then return r.result; end if;
 for q in select value from jsonb_array_elements(r.snapshot) loop
  answer:=coalesce(p_answers->>(q->>'id'),'');
  if length(answer)>10000 then raise exception 'Resposta muito longa.'; end if;
  outcome:=public.qb_outcome(q,answer);
  insert into public.qb_attempts(user_id,question_id,run_id,response,outcome) values(auth.uid(),(q->>'id')::uuid,r.id,answer,outcome);
  rows:=rows||jsonb_build_array(jsonb_build_object('id',q->>'id','response',answer,'outcome',outcome,'correct_index',q->'correct_index','explanation',q->'explanation'));
 end loop;
 select jsonb_build_object('correct',count(*) filter(where j->>'outcome'='correct'),'wrong',count(*) filter(where j->>'outcome'='wrong'),'blank',count(*) filter(where j->>'outcome'='blank'),'discursive',count(*) filter(where j->>'outcome'='discursive'),'annulled',count(*) filter(where j->>'outcome'='annulled'),'answers',rows) into v_result from jsonb_array_elements(rows) j;
 update public.qb_runs set status='finished',result=v_result,finished_at=now() where id=p_id;
 return v_result;
end; $$;

-- Accuracy reflects the latest answer to each question, not repeated attempts.
-- Professional views are only available for linked students, not all students.
create function public.qb_stats(p_student uuid default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare target uuid:=coalesce(p_student,auth.uid()); result jsonb;
begin
 if not public.qb_can_follow(target) then raise exception 'Acesso negado.'; end if;
 with latest as (select distinct on(question_id) question_id,outcome from public.qb_attempts where user_id=target and outcome<>'blank' order by question_id,id desc),
 groups as (select s.name subject,t.name topic,t.subtopic,q.difficulty,count(*) attempted,count(*) filter(where l.outcome='correct') correct,count(*) filter(where l.outcome='wrong') wrong
 from latest l join public.qb_questions q on q.id=l.question_id join public.private_lesson_subjects s on s.id=q.subject_id left join public.qb_topics t on t.id=q.topic_id group by s.name,t.name,t.subtopic,q.difficulty)
 select jsonb_build_object('total',(select count(*) from latest),'correct',(select count(*) from latest where outcome='correct'),'wrong',(select count(*) from latest where outcome='wrong'),'favorites',(select count(*) from public.qb_favorites where user_id=target),'groups',coalesce((select jsonb_agg(to_jsonb(g) order by g.wrong desc,g.subject,g.topic) from groups g),'[]'::jsonb),
 'runs',coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (select id,title,status,created_at,finished_at,jsonb_array_length(r.snapshot) as question_count,r.result-'answers' result from public.qb_runs r where user_id=target order by created_at desc limit 50)x),'[]'::jsonb)) into result;
 return result;
end; $$;
create function public.qb_admin_stats() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not public.is_admin() then raise exception 'Acesso negado.'; end if;
 return coalesce((select jsonb_agg(to_jsonb(g) order by g.wrong desc,g.subject,g.topic) from (
 select s.name subject,t.name topic,t.subtopic,q.difficulty,count(*) attempted,count(*) filter(where a.outcome='correct') correct,count(*) filter(where a.outcome='wrong') wrong,count(distinct a.user_id) students
 from (select distinct on(user_id,question_id) user_id,question_id,outcome from public.qb_attempts where outcome<>'blank' order by user_id,question_id,id desc) a
 join public.profiles p on p.id=a.user_id and p.role='student' join public.qb_questions q on q.id=a.question_id join public.private_lesson_subjects s on s.id=q.subject_id left join public.qb_topics t on t.id=q.topic_id
 group by s.name,t.name,t.subtopic,q.difficulty order by wrong desc limit 200)g),'[]'::jsonb);
end; $$;

-- Bound external AI spend. The import request still requires server configuration.
create table public.qb_ai_import_usage (
 user_id uuid not null references public.profiles(id) on delete cascade, day date not null, requests int not null default 0,
 primary key(user_id,day)
);
alter table public.qb_ai_import_usage enable row level security;
revoke all on public.qb_ai_import_usage from public,anon,authenticated;
create function public.qb_claim_ai_import() returns void language plpgsql security definer set search_path='' as $$
declare today date:=(now() at time zone 'America/Recife')::date; n int;
begin
 if not public.qb_staff() then raise exception 'Acesso negado.'; end if;
 insert into public.qb_ai_import_usage(user_id,day,requests) values(auth.uid(),today,1)
 on conflict(user_id,day) do update set requests=public.qb_ai_import_usage.requests+1 where public.qb_ai_import_usage.requests<10
 returning requests into n;
 if n is null then raise exception 'Limite de 10 extrações de PDF por dia alcançado.'; end if;
end; $$;
revoke all on function public.qb_claim_ai_import() from public,anon,authenticated;
grant execute on function public.qb_claim_ai_import() to authenticated;

-- Never expose internal helpers or direct table reads to clients.
revoke all on function public.qb_staff(),public.qb_access(),public.qb_can_follow(uuid),public.qb_image_read(text),public.qb_catalog(),public.qb_add_topic(uuid,text,text),public.qb_upsert_questions(jsonb),public.qb_review(uuid,text,text),public.qb_staff_questions(text,text,int),public.qb_public(public.qb_questions),public.qb_matches(public.qb_questions,jsonb),public.qb_questions_page(jsonb,int),public.qb_outcome(jsonb,text),public.qb_answer(uuid,text),public.qb_favorite(uuid,boolean),public.qb_create_exam(text,text,uuid[],text,int,uuid,date),public.qb_list_exams(uuid),public.qb_start_run(uuid,jsonb,int),public.qb_get_run(uuid),public.qb_finish_run(uuid,jsonb),public.qb_stats(uuid),public.qb_admin_stats() from public,anon,authenticated;
grant execute on function public.qb_staff(),public.qb_access(),public.qb_image_read(text),public.qb_catalog(),public.qb_add_topic(uuid,text,text),public.qb_upsert_questions(jsonb),public.qb_review(uuid,text,text),public.qb_staff_questions(text,text,int),public.qb_questions_page(jsonb,int),public.qb_answer(uuid,text),public.qb_favorite(uuid,boolean),public.qb_create_exam(text,text,uuid[],text,int,uuid,date),public.qb_list_exams(uuid),public.qb_start_run(uuid,jsonb,int),public.qb_get_run(uuid),public.qb_finish_run(uuid,jsonb),public.qb_stats(uuid),public.qb_admin_stats() to authenticated;

commit;
