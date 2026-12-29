-- Inventário somente de leitura, derivado das questões cadastradas.
create schema if not exists qb_inventory_private;
revoke all on schema qb_inventory_private from public, anon, authenticated;
grant usage on schema qb_inventory_private to authenticated;
create or replace function qb_inventory_private.included_exams()
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not public.is_admin() then
  raise exception 'Acesso restrito à administração.' using errcode='42501';
 end if;
 return coalesce((select jsonb_agg(to_jsonb(e)) from (
with source as (
select q.board,q.exam_name,q.exam_year,q.status,
substring(q.source_reference from '(?i)([12])º dia') as day,
lower(substring(q.source_reference from '(?i)caderno[[:space:]]+([0-9]+[[:space:]]+[[:alpha:]]+)')) as booklet,
substring(q.source_reference from '(?i)tipo[[:space:]]+([0-9]+)') as exam_type
from public.qb_questions q where not q.annulled and q.status <> 'archived' and nullif(btrim(q.exam_name),'') is not null)
select board,exam_name,exam_year,day,booklet,exam_type,count(*) as total,count(*) filter(where status='published') as published,count(*) filter(where status='suspended') as suspended
from source group by board,exam_name,exam_year,day,booklet,exam_type order by board,exam_name,exam_year desc,day,booklet,exam_type
 ) e),'[]'::jsonb);
end;
$$;
revoke all on function qb_inventory_private.included_exams() from public, anon, authenticated;
grant execute on function qb_inventory_private.included_exams() to authenticated;
create or replace function public.qb_included_exams()
returns jsonb language sql stable security invoker set search_path='' as $$
 select qb_inventory_private.included_exams();
$$;
revoke all on function public.qb_included_exams() from public, anon, authenticated;
grant execute on function public.qb_included_exams() to authenticated;
