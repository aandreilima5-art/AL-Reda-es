alter table public.qb_exams add column if not exists source_simulado_id uuid references public.simulado_exams(id);
create unique index if not exists qb_exams_source_simulado_unique on public.qb_exams(source_simulado_id);
create or replace function public.qb_link_simulado_exam(p_id uuid)
returns void language plpgsql security invoker set search_path='' as $$
declare e public.simulado_exams%rowtype; ids uuid[]; expected integer; board_name text; exam_year_value integer; prefix text; lang text;
begin
 select * into e from public.simulado_exams where id=p_id and published and source_key is not null;
 if not found then return; end if;
 prefix:=split_part(e.source_key,':',1);lang:=split_part(e.source_key,':',2);
 select count(*) into expected from jsonb_array_elements(e.questions) q where q->>'answer'<>'X';
 -- Online practice uses the existing 200-question limit. Correction still supports up to 300.
 if expected<1 or expected>200 then return; end if;
 select array_agg(q.id order by (item->>'number')::int),min(q.board),min(q.exam_year)
 into ids,board_name,exam_year_value
 from jsonb_array_elements(e.questions) item
 join public.qb_questions q on split_part(q.source_reference,' · ',2) ~ ('^'||prefix||'-[0-9]+(-EN|-ES)?$')
 and (substring(split_part(q.source_reference,' · ',2) from '-([0-9]+)(?:-EN|-ES)?$'))::int=(item->>'original_number')::int
 join public.private_lesson_subjects s on s.id=q.subject_id
 where item->>'answer'<>'X' and q.status='published' and not q.annulled and q.kind='multiple'
 and substr('ABCDE',q.correct_index+1,1)=item->>'answer'
 and (case lang when 'en' then lower(s.name)<>'espanhol' when 'es' then lower(s.name)<>'inglês' else lower(s.name) not in ('inglês','espanhol') end);
 if coalesce(cardinality(ids),0)<>expected then raise exception 'A versão não possui todas as questões válidas para a prática online.'; end if;
 insert into public.qb_exams(title,kind,board,exam_year,question_ids,source_simulado_id)
 values(e.title,'official',board_name,exam_year_value,ids,e.id) on conflict(source_simulado_id) do nothing;
end; $$;
revoke all on function public.qb_link_simulado_exam(uuid) from public,anon,authenticated;
grant execute on function public.qb_link_simulado_exam(uuid) to service_role;
create or replace function public.qb_link_simulado_exam_trigger()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.source_key is not null and new.published then perform public.qb_link_simulado_exam(new.id); end if;
 return new;
end; $$;
revoke all on function public.qb_link_simulado_exam_trigger() from public,anon,authenticated;
grant execute on function public.qb_link_simulado_exam_trigger() to service_role;
create trigger qb_link_integrated_simulado after insert on public.simulado_exams for each row execute function public.qb_link_simulado_exam_trigger();
select public.qb_link_simulado_exam(id) from public.simulado_exams where source_key is not null and published;
