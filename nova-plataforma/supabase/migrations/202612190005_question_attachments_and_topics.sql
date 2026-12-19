begin;

alter table public.student_general_questions
  add column if not exists attachment_path text,
  add column if not exists attachment_name text;
create unique index if not exists student_general_questions_attachment_unique
  on public.student_general_questions(attachment_path) where attachment_path is not null;
alter table public.student_general_questions drop constraint if exists student_general_questions_attachment_pair;
alter table public.student_general_questions add constraint student_general_questions_attachment_pair
  check((attachment_path is null and attachment_name is null) or
  (attachment_path is not null and attachment_name is not null and length(attachment_name) between 1 and 180));

-- Private storage, direct browser upload bypasses the serverless request body limit.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('student-general-questions','student-general-questions',false,10485760,
  array['application/pdf','image/jpeg','image/png','image/webp']::text[])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists general_question_attachment_upload on storage.objects;
create policy general_question_attachment_upload on storage.objects for insert to authenticated
with check (
  bucket_id='student-general-questions'
  and split_part(name,'/',1)=auth.uid()::text
  and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}[.](pdf|jpg|png|webp)$'
  and exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='student'::public.app_role)
);
drop policy if exists general_question_attachment_read on storage.objects;
create policy general_question_attachment_read on storage.objects for select to authenticated
using (
  bucket_id='student-general-questions'
  and (split_part(name,'/',1)=auth.uid()::text
    or exists(select 1 from public.student_general_questions q where q.attachment_path=storage.objects.name))
);
drop policy if exists general_question_attachment_cleanup on storage.objects;
create policy general_question_attachment_cleanup on storage.objects for delete to authenticated
using(
  bucket_id='student-general-questions'
  and split_part(name,'/',1)=auth.uid()::text
  and not exists(select 1 from public.student_general_questions q where q.attachment_path=storage.objects.name)
);

create or replace function public.submit_general_question_with_attachment(
  discipline_id uuid, question_title text, question_body text, file_path text, file_name text
) returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); result_id uuid; object_mime text; object_size text;
begin
  if actor is null or file_path is null or file_name is null or length(btrim(file_name)) not between 1 and 180 then
    raise exception 'Anexo inválido.';
  end if;
  if split_part(file_path,'/',1)<>actor::text or file_path !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}[.](pdf|jpg|png|webp)$' then
    raise exception 'Anexo inválido.';
  end if;
  select o.metadata->>'mimetype',o.metadata->>'size' into object_mime,object_size
    from storage.objects o where o.bucket_id='student-general-questions' and o.name=file_path for share;
  if not found or object_mime is null or object_mime not in ('application/pdf','image/jpeg','image/png','image/webp')
    or object_size is null or object_size !~ '^[0-9]+$' then raise exception 'Arquivo inválido ou não encontrado.'; end if;
  if object_size::numeric<1 or object_size::numeric>10485760 then raise exception 'Arquivo excede o limite de 10 MB.'; end if;
  if (object_mime='application/pdf' and right(file_path,4)<>'.pdf')
    or (object_mime='image/jpeg' and right(file_path,4)<>'.jpg')
    or (object_mime='image/png' and right(file_path,4)<>'.png')
    or (object_mime='image/webp' and right(file_path,5)<>'.webp') then raise exception 'Tipo de arquivo inválido.'; end if;
  result_id:=public.submit_general_question(discipline_id,question_title,question_body);
  update public.student_general_questions set attachment_path=file_path,attachment_name=btrim(file_name)
    where id=result_id and student_id=actor;
  return result_id;
end; $$;
revoke all on function public.submit_general_question_with_attachment(uuid,text,text,text,text) from public,anon;
grant execute on function public.submit_general_question_with_attachment(uuid,text,text,text,text) to authenticated;

-- Aggregate the actual submissions by discipline and a normalized topic label.
-- Similar meanings with different wording remain separate; no inferred semantic grouping.
create or replace function public.general_question_topic_stats(period_days integer)
returns table(subject_id uuid, subject_name text, topic text, topic_key text,
  question_count bigint, pending_count bigint, student_count bigint)
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not coalesce(public.is_admin(),false) then raise exception 'Acesso administrativo necessário.'; end if;
  if period_days is null or period_days not in (30,90,180,365) then raise exception 'Período inválido.'; end if;
  return query
  with normalized as (
    select q.subject_id,q.subject_name,q.title,q.status,q.student_id,
      coalesce(nullif(btrim(regexp_replace(translate(lower(btrim(q.title)),
        'áàâãäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc'),
        '[^[:alnum:]]+',' ','g')),''),lower(btrim(q.title))) as topic_key
    from public.student_general_questions q
    where q.created_at>=now()-make_interval(days=>period_days)
  )
  select n.subject_id,min(n.subject_name),min(n.title),n.topic_key,count(*),
    count(*) filter(where n.status='pending'),count(distinct n.student_id)
  from normalized n group by n.subject_id,n.topic_key
  order by count(*) desc,count(*) filter(where n.status='pending') desc,min(n.title)
  limit 12;
end; $$;
revoke all on function public.general_question_topic_stats(integer) from public,anon;
grant execute on function public.general_question_topic_stats(integer) to authenticated;
commit;
