begin;

alter table public.essay_prompts
  add column if not exists support_pdf_path text,
  add column if not exists support_pdf_name text,
  add column if not exists answer_sheet_pdf_path text,
  add column if not exists answer_sheet_pdf_name text;

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('essay-theme-pdfs','essay-theme-pdfs',false,20971520,array['application/pdf'])
on conflict (id) do update set public=false,file_size_limit=excluded.file_size_limit,
 allowed_mime_types=excluded.allowed_mime_types;

create index if not exists essay_prompts_support_pdf_idx on public.essay_prompts(support_pdf_path) where support_pdf_path is not null;
create index if not exists essay_prompts_sheet_pdf_idx on public.essay_prompts(answer_sheet_pdf_path) where answer_sheet_pdf_path is not null;

drop policy if exists essay_theme_pdf_read on storage.objects;
create policy essay_theme_pdf_read on storage.objects for select to authenticated using (
 bucket_id='essay-theme-pdfs' and (public.is_admin() or exists (
  select 1 from public.essay_prompts p where p.support_pdf_path=objects.name or p.answer_sheet_pdf_path=objects.name
 ))
);
drop policy if exists essay_theme_pdf_upload on storage.objects;
create policy essay_theme_pdf_upload on storage.objects for insert to authenticated with check (
 bucket_id='essay-theme-pdfs' and public.is_admin()
 and name ~ ('^' || auth.uid()::text || '/[0-9a-f-]{36}\.pdf$')
);
drop policy if exists essay_theme_pdf_delete_unused on storage.objects;
create policy essay_theme_pdf_delete_unused on storage.objects for delete to authenticated using (
 bucket_id='essay-theme-pdfs' and public.is_admin() and not exists (
  select 1 from public.essay_prompts p where p.support_pdf_path=objects.name or p.answer_sheet_pdf_path=objects.name
 )
);

-- Validate attachment references even for direct PostgREST writes.
create or replace function public.validate_essay_theme_pdf(file_path text,file_name text)
returns void language plpgsql security definer set search_path='' as $$
begin
 if file_path is null and file_name is null then return; end if;
 if file_path is null or file_name is null or char_length(file_name) not between 5 and 180
  or file_name ~ '[[:cntrl:]/]' or position(chr(92) in file_name)>0
  or lower(right(file_name,4))<>'.pdf'
  or file_path !~ ('^' || auth.uid()::text || '/[0-9a-f-]{36}\.pdf$')
  or not exists(select 1 from storage.objects o where o.bucket_id='essay-theme-pdfs' and o.name=file_path
   and o.metadata->>'mimetype'='application/pdf'
   and case when o.metadata->>'size' ~ '^[0-9]+$' then (o.metadata->>'size')::numeric between 1 and 20971520 else false end)
 then raise exception 'PDF inválido ou não encontrado. Envie um arquivo PDF de até 20 MB.'; end if;
end; $$;
revoke all on function public.validate_essay_theme_pdf(text,text) from public,anon,authenticated;

create or replace function public.check_essay_theme_pdfs()
returns trigger language plpgsql security definer set search_path='' as $$
declare support_changed boolean; sheet_changed boolean;
begin
 if tg_op='INSERT' then
  support_changed:=new.support_pdf_path is not null or new.support_pdf_name is not null;
  sheet_changed:=new.answer_sheet_pdf_path is not null or new.answer_sheet_pdf_name is not null;
 else
  support_changed:=(new.support_pdf_path,new.support_pdf_name) is distinct from (old.support_pdf_path,old.support_pdf_name);
  sheet_changed:=(new.answer_sheet_pdf_path,new.answer_sheet_pdf_name) is distinct from (old.answer_sheet_pdf_path,old.answer_sheet_pdf_name);
 end if;
 if support_changed or sheet_changed then
  if not coalesce(public.is_admin(),false) then raise exception 'Apenas administradores podem gerenciar PDFs dos temas.'; end if;
  if support_changed then perform public.validate_essay_theme_pdf(new.support_pdf_path,new.support_pdf_name); end if;
  if sheet_changed then perform public.validate_essay_theme_pdf(new.answer_sheet_pdf_path,new.answer_sheet_pdf_name); end if;
 end if;
 return new;
end; $$;
revoke all on function public.check_essay_theme_pdfs() from public,anon,authenticated;
drop trigger if exists check_essay_theme_pdfs on public.essay_prompts;
create trigger check_essay_theme_pdfs before insert or update on public.essay_prompts
for each row execute function public.check_essay_theme_pdfs();

-- Weekly publications can be linked explicitly, or matched exactly to a
-- unique existing bank prompt (same scope, title and proposal).
create or replace function public.list_student_weekly_essay_topic_materials()
returns table(topic_id uuid,prompt_id uuid,support_pdf_name text,answer_sheet_pdf_name text)
language sql stable security definer set search_path='' as $$
 select t.id,p.id,p.support_pdf_name,p.answer_sheet_pdf_name
 from public.list_student_weekly_essay_topics() t
 join public.dashboard_content d on d.id=t.id
 join lateral (
  select ep.id,ep.support_pdf_name,ep.answer_sheet_pdf_name
  from public.essay_prompts ep
  where ep.course_id is not distinct from t.course_id and ep.title=t.title
   and ep.statement=t.body and ep.status='published'
   and (ep.id=d.essay_prompt_id or (select count(*) from public.essay_prompts x
     where x.course_id is not distinct from t.course_id and x.title=t.title
     and x.statement=t.body and x.status='published')=1)
  order by (ep.id=d.essay_prompt_id) desc nulls last limit 1
 ) p on true
 where p.support_pdf_name is not null or p.answer_sheet_pdf_name is not null;
$$;
revoke all on function public.list_student_weekly_essay_topic_materials() from public,anon;
grant execute on function public.list_student_weekly_essay_topic_materials() to authenticated;

create or replace function public.publish_essay_prompt_as_weekly(target_prompt_id uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare p public.essay_prompts%rowtype; result_id uuid;
begin
 if not coalesce(public.is_admin(),false) then raise exception 'Apenas administradores podem publicar temas.'; end if;
 select * into p from public.essay_prompts where id=target_prompt_id for update;
 if not found or p.status<>'published' then raise exception 'Tema indisponível.'; end if;
 if char_length(p.title) not between 1 and 180 or char_length(p.statement) not between 1 and 12000 then
  raise exception 'A proposta semanal deve ter até 12.000 caracteres.';
 end if;
 select d.id into result_id from public.dashboard_content d
 where d.essay_prompt_id=p.id and d.content_type='weekly_topic' and d.published and d.pinned
  and d.title=p.title and d.body=p.statement and d.course_id is not distinct from p.course_id
  and d.starts_at<=now() and (d.ends_at is null or d.ends_at>now())
  and not exists(select 1 from public.dashboard_content newer where newer.content_type='weekly_topic'
   and newer.published and newer.pinned and newer.starts_at>d.starts_at and newer.starts_at<=now()
   and (newer.ends_at is null or newer.ends_at>now()) and newer.course_id is not distinct from d.course_id)
 order by d.starts_at desc limit 1;
 if result_id is null then
  insert into public.dashboard_content(content_type,title,body,course_id,essay_prompt_id,published,pinned,starts_at,ends_at,created_by)
  values('weekly_topic',p.title,p.statement,p.course_id,p.id,true,true,now(),now()+interval '7 days',auth.uid())
  returning id into result_id;
 end if;
 return result_id;
end; $$;
revoke all on function public.publish_essay_prompt_as_weekly(uuid) from public,anon;
grant execute on function public.publish_essay_prompt_as_weekly(uuid) to authenticated;

commit;
