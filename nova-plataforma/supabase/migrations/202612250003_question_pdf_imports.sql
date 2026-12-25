begin;
create table public.qb_pdf_imports (
 id uuid primary key default gen_random_uuid(), owner_id uuid references public.profiles(id) on delete set null,
 filename text not null, answer_filename text not null default '', source_reference text not null, question_range text not null default '',
 status text not null default 'processing' check(status in ('processing','ready','saved','failed')),
 extracted int not null default 0, saved int not null default 0, duplicates int not null default 0,
 warning text not null default '', drafts jsonb not null default '[]'::jsonb,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index qb_pdf_import_owner on public.qb_pdf_imports(owner_id,created_at desc);
alter table public.qb_pdf_imports enable row level security;
revoke all on public.qb_pdf_imports from public,anon,authenticated;

create function public.qb_pdf_import_begin(p_filename text,p_answer_filename text,p_reference text,p_range text) returns uuid
language plpgsql security definer set search_path='' as $$
declare result uuid;
begin
 if not public.qb_staff() then raise exception 'Acesso negado.'; end if;
 perform public.qb_claim_ai_import();
 insert into public.qb_pdf_imports(owner_id,filename,answer_filename,source_reference,question_range)
 values(auth.uid(),left(p_filename,250),left(coalesce(p_answer_filename,''),250),left(p_reference,600),left(coalesce(p_range,''),120)) returning id into result;
 return result;
end; $$;

create function public.qb_pdf_import_finish(p_id uuid,p_rows jsonb,p_warning text,p_failed boolean default false) returns void
language plpgsql security definer set search_path='' as $$
begin
 if not public.qb_staff() then raise exception 'Acesso negado.'; end if;
 if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows)>25 or pg_column_size(p_rows)>2000000 then raise exception 'Lote inválido.'; end if;
 if not p_failed and jsonb_array_length(p_rows)=0 then raise exception 'Lote vazio.'; end if;
 update public.qb_pdf_imports set status=case when p_failed then 'failed' else 'ready' end,
 drafts=case when p_failed then '[]'::jsonb else p_rows end, extracted=jsonb_array_length(p_rows),
 warning=left(coalesce(p_warning,''),2000),updated_at=now()
 where id=p_id and owner_id=auth.uid() and status='processing';
 if not found then raise exception 'Importação indisponível.'; end if;
end; $$;

create function public.qb_pdf_import_history() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.qb_staff() then raise exception 'Acesso negado.'; end if;
 return coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (
 select id,filename,answer_filename,source_reference,question_range,
 case when status='processing' and updated_at<now()-interval '15 minutes' then 'failed' else status end status,
 extracted,saved,duplicates,case when status='processing' and updated_at<now()-interval '15 minutes' then 'Processamento interrompido. Importe novamente.' else warning end warning,
 created_at,owner_id=auth.uid() owned from public.qb_pdf_imports
 where owner_id=auth.uid() or public.is_admin() order by created_at desc limit 60
 )x),'[]'::jsonb);
end; $$;

create function public.qb_pdf_import_resume(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if not public.qb_staff() then raise exception 'Acesso negado.'; end if;
 select jsonb_build_object('rows',drafts,'warning',warning) into result from public.qb_pdf_imports
 where id=p_id and owner_id=auth.uid() and status='ready';
 if result is null then raise exception 'Importação indisponível.'; end if;
 return result;
end; $$;

create function public.qb_pdf_import_save(p_id uuid,p_rows jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare batch public.qb_pdf_imports%rowtype; result jsonb; clean jsonb;
begin
 if not public.qb_staff() then raise exception 'Acesso negado.'; end if;
 select * into batch from public.qb_pdf_imports where id=p_id and owner_id=auth.uid() for update;
 if not found then raise exception 'Importação indisponível.'; end if;
 if batch.status='saved' then return jsonb_build_object('saved',batch.saved,'duplicates',batch.duplicates); end if;
 if batch.status<>'ready' or jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and batch.extracted or pg_column_size(p_rows)>2000000 then raise exception 'Lote inválido.'; end if;
 -- Never allow an imported batch to edit any pre-existing question.
 select jsonb_agg(value-'id'-'status'-'author_id'-'reviewed_by') into clean from jsonb_array_elements(p_rows);
 result:=public.qb_upsert_questions(clean);
 update public.qb_pdf_imports set status='saved',saved=(result->>'saved')::int,duplicates=(result->>'duplicates')::int,drafts='[]'::jsonb,updated_at=now() where id=p_id;
 return result;
end; $$;

create function public.qb_review_bulk(p_ids uuid[]) returns jsonb
language plpgsql security definer set search_path='' as $$
declare qid uuid; approved int:=0; blocked jsonb:='[]'::jsonb;
begin
 if not public.is_admin() then raise exception 'Somente a administração pode publicar.'; end if;
 if coalesce(cardinality(p_ids),0) not between 1 and 100 then raise exception 'Selecione de 1 a 100 questões.'; end if;
 for qid in select distinct x from unnest(p_ids) x loop
  begin
   perform public.qb_review(qid,'published','');
   approved:=approved+1;
  exception when raise_exception then
   blocked:=blocked||jsonb_build_array(jsonb_build_object('id',qid,'reason',sqlerrm));
  end;
 end loop;
 return jsonb_build_object('approved',approved,'blocked',blocked);
end; $$;

revoke all on function public.qb_pdf_import_begin(text,text,text,text),public.qb_pdf_import_finish(uuid,jsonb,text,boolean),public.qb_pdf_import_history(),public.qb_pdf_import_resume(uuid),public.qb_pdf_import_save(uuid,jsonb),public.qb_review_bulk(uuid[]) from public,anon,authenticated;
grant execute on function public.qb_pdf_import_begin(text,text,text,text),public.qb_pdf_import_finish(uuid,jsonb,text,boolean),public.qb_pdf_import_history(),public.qb_pdf_import_resume(uuid),public.qb_pdf_import_save(uuid,jsonb),public.qb_review_bulk(uuid[]) to authenticated;
commit;
