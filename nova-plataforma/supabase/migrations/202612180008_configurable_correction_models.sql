-- Modelos de correção configuráveis e snapshots imutáveis por devolutiva.
begin;
alter table public.essay_corrections
  add column if not exists rubric_id uuid references public.essay_rubrics(id) on delete set null,
  add column if not exists rubric_snapshot jsonb not null default '{}'::jsonb;
create index if not exists essay_corrections_rubric_idx on public.essay_corrections(rubric_id, completed_at desc);
-- A rubrica fica arquivada em vez de excluída; snapshots preservam os critérios antigos.
alter table public.essay_rubrics add column if not exists instructions text;
alter table public.essay_rubrics add column if not exists is_system_default boolean not null default false;
-- Critérios editáveis não podem alterar a fotografia histórica já gravada em essay_corrections.
create or replace function public.capture_correction_rubric_snapshot()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare rubric_row public.essay_rubrics%rowtype; criteria_json jsonb;
begin
  if new.status = 'completed'::public.correction_status
     and (tg_op = 'INSERT' or old.status <> 'completed'::public.correction_status)
     and new.rubric_id is not null then
    select * into rubric_row from public.essay_rubrics where id = new.rubric_id;
    select coalesce(jsonb_agg(jsonb_build_object(
      'id',rc.id,'title',rc.title,'description',rc.description,
      'max_score',rc.max_score,'sort_order',rc.sort_order
    ) order by rc.sort_order,rc.created_at),'[]'::jsonb)
    into criteria_json from public.rubric_criteria rc where rc.rubric_id = new.rubric_id;
    new.rubric_snapshot := jsonb_build_object(
      'id',rubric_row.id,'title',rubric_row.title,'description',rubric_row.description,
      'instructions',rubric_row.instructions,'max_score',rubric_row.max_score,
      'criteria',criteria_json,'captured_at',coalesce(new.completed_at,now())
    );
  end if;
  return new;
end;
$$;
drop trigger if exists essay_correction_rubric_snapshot on public.essay_corrections;
create trigger essay_correction_rubric_snapshot
before insert or update of status on public.essay_corrections
for each row execute function public.capture_correction_rubric_snapshot();
-- Modelos globais: administradores gerenciam; corretores e alunos podem consultar modelos ativos.
drop policy if exists essay_rubrics_read_authorized on public.essay_rubrics;
create policy essay_rubrics_read_authorized on public.essay_rubrics for select to authenticated
using (public.is_admin() or (is_active and (course_id is null or public.has_active_enrollment(course_id) or public.is_active_course_instructor(course_id))));
drop policy if exists rubric_criteria_read_authorized on public.rubric_criteria;
create policy rubric_criteria_read_authorized on public.rubric_criteria for select to authenticated
using (exists(select 1 from public.essay_rubrics r where r.id=rubric_id and (public.is_admin() or r.is_active)));
grant select,insert,update,delete on public.essay_rubrics,public.rubric_criteria to authenticated;
revoke all on function public.capture_correction_rubric_snapshot() from public,anon,authenticated;
commit;
