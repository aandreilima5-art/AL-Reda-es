-- Banco de temas, eixos e histórico analítico das competências do ENEM.
begin;

create table if not exists public.essay_axes (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  description text,
  is_active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.essay_prompts
  add column if not exists axis_id uuid references public.essay_axes(id) on delete set null,
  add column if not exists archived_at timestamptz;

-- Turmas são grupos vinculados a um curso; a matrícula define a turma do aluno.
create table if not exists public.course_groups (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  name text not null,
  description text,
  is_active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique(course_id, name)
);
alter table public.course_enrollments
  add column if not exists group_id uuid references public.course_groups(id) on delete set null;
create index if not exists course_groups_course_idx on public.course_groups(course_id, is_active);
create index if not exists course_enrollments_group_idx on public.course_enrollments(group_id);

alter table public.essay_corrections
  add column if not exists c1_score numeric(5,2) check (c1_score is null or c1_score between 0 and 200),
  add column if not exists c2_score numeric(5,2) check (c2_score is null or c2_score between 0 and 200),
  add column if not exists c3_score numeric(5,2) check (c3_score is null or c3_score between 0 and 200),
  add column if not exists c4_score numeric(5,2) check (c4_score is null or c4_score between 0 and 200),
  add column if not exists c5_score numeric(5,2) check (c5_score is null or c5_score between 0 and 200);

create index if not exists essay_prompts_axis_idx on public.essay_prompts(axis_id, status);
create index if not exists essay_corrections_completed_idx on public.essay_corrections(completed_at desc)
  where status = 'completed';

create table if not exists public.essay_performance_snapshots (
  id uuid primary key default gen_random_uuid(),
  correction_id uuid not null unique references public.essay_corrections(id) on delete restrict,
  essay_id uuid not null references public.essays(id) on delete restrict,
  student_id uuid not null references public.profiles(id) on delete restrict,
  course_id uuid references public.courses(id) on delete set null,
  prompt_id uuid references public.essay_prompts(id) on delete set null,
  axis_id uuid references public.essay_axes(id) on delete set null,
  group_id uuid references public.course_groups(id) on delete set null,
  group_name text,
  theme_title text,
  axis_name text,
  total_score numeric(7,2),
  c1_score numeric(5,2),
  c2_score numeric(5,2),
  c3_score numeric(5,2),
  c4_score numeric(5,2),
  c5_score numeric(5,2),
  completed_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists essay_performance_snapshots_date_idx
  on public.essay_performance_snapshots(completed_at desc);
create index if not exists essay_performance_snapshots_course_idx
  on public.essay_performance_snapshots(course_id, completed_at desc);
create index if not exists essay_performance_snapshots_axis_idx
  on public.essay_performance_snapshots(axis_id, completed_at desc);
create index if not exists essay_performance_snapshots_student_idx
  on public.essay_performance_snapshots(student_id, completed_at desc);

create or replace function public.capture_essay_performance_snapshot()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  essay_row public.essays%rowtype;
  prompt_row public.essay_prompts%rowtype;
  axis_label text;
  selected_group_id uuid;
  selected_group_name text;
begin
  if new.status <> 'completed'::public.correction_status then
    return new;
  end if;

  select * into essay_row from public.essays where id = new.essay_id;
  if essay_row.id is null then
    raise exception 'Redação não encontrada para registrar o histórico.';
  end if;

  if essay_row.prompt_id is not null then
    select * into prompt_row from public.essay_prompts where id = essay_row.prompt_id;
    if prompt_row.axis_id is not null then
      select name into axis_label from public.essay_axes where id = prompt_row.axis_id;
    end if;
  end if;

  if essay_row.course_id is not null then
    select ce.group_id, cg.name into selected_group_id, selected_group_name
    from public.course_enrollments ce
    left join public.course_groups cg on cg.id = ce.group_id
    where ce.course_id = essay_row.course_id
      and ce.student_id = essay_row.student_id
      and ce.status = 'active'::public.enrollment_status
    order by ce.created_at desc
    limit 1;
  end if;

  insert into public.essay_performance_snapshots (
    correction_id, essay_id, student_id, course_id, prompt_id, axis_id, group_id, group_name,
    theme_title, axis_name, total_score,
    c1_score, c2_score, c3_score, c4_score, c5_score, completed_at
  ) values (
    new.id, new.essay_id, essay_row.student_id, essay_row.course_id, essay_row.prompt_id,
    prompt_row.axis_id, selected_group_id, selected_group_name,
    coalesce(prompt_row.title, essay_row.title), axis_label, new.score,
    new.c1_score, new.c2_score, new.c3_score, new.c4_score, new.c5_score,
    coalesce(new.completed_at, now())
  )
  on conflict (correction_id) do nothing;

  return new;
end;
$$;

drop trigger if exists essay_performance_snapshot_after_completion on public.essay_corrections;
create trigger essay_performance_snapshot_after_completion
after insert or update of status on public.essay_corrections
for each row execute function public.capture_essay_performance_snapshot();

-- Backfill de correções já concluídas, preservando a associação temática atual quando disponível.
insert into public.essay_performance_snapshots (
  correction_id, essay_id, student_id, course_id, prompt_id, axis_id, group_id, group_name,
  theme_title, axis_name, total_score,
  c1_score, c2_score, c3_score, c4_score, c5_score, completed_at
)
select
  ec.id, e.id, e.student_id, e.course_id, e.prompt_id, ep.axis_id, ce.group_id, cg.name,
  coalesce(ep.title, e.title), ea.name, ec.score,
  ec.c1_score, ec.c2_score, ec.c3_score, ec.c4_score, ec.c5_score,
  coalesce(ec.completed_at, ec.updated_at, ec.created_at)
from public.essay_corrections ec
join public.essays e on e.id = ec.essay_id
left join public.essay_prompts ep on ep.id = e.prompt_id
left join public.essay_axes ea on ea.id = ep.axis_id
left join lateral (
  select ce.group_id from public.course_enrollments ce
  where ce.course_id = e.course_id and ce.student_id = e.student_id
    and ce.status = 'active'::public.enrollment_status
  order by ce.created_at desc limit 1
) ce on true
left join public.course_groups cg on cg.id = ce.group_id
where ec.status = 'completed'
on conflict (correction_id) do nothing;

alter table public.essay_axes enable row level security;
alter table public.course_groups enable row level security;
alter table public.essay_performance_snapshots enable row level security;

drop policy if exists course_groups_admin_all on public.course_groups;
create policy course_groups_admin_all on public.course_groups
for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists essay_axes_read_authenticated on public.essay_axes;
create policy essay_axes_read_authenticated on public.essay_axes
for select to authenticated using (is_active or public.is_admin());
drop policy if exists essay_axes_admin_insert on public.essay_axes;
create policy essay_axes_admin_insert on public.essay_axes
for insert to authenticated with check (public.is_admin());
drop policy if exists essay_axes_admin_update on public.essay_axes;
create policy essay_axes_admin_update on public.essay_axes
for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists essay_axes_admin_delete on public.essay_axes;
create policy essay_axes_admin_delete on public.essay_axes
for delete to authenticated using (public.is_admin());

drop policy if exists essay_performance_snapshots_admin_read on public.essay_performance_snapshots;
create policy essay_performance_snapshots_admin_read on public.essay_performance_snapshots
for select to authenticated using (public.is_admin());

grant select, insert, update, delete on public.essay_axes to authenticated;
grant select, insert, update, delete on public.course_groups to authenticated;
grant select on public.essay_performance_snapshots to authenticated;
revoke insert, update, delete on public.essay_performance_snapshots from anon, authenticated;
revoke all on function public.capture_essay_performance_snapshot() from public, anon, authenticated;

commit;
