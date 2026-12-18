begin;

-- 1) O mentor vinculado pode consultar o nome do aluno mesmo quando a matrícula
-- estiver pausada/concluída; não amplia a leitura para outros profissionais.
drop policy if exists profiles_read_mentorship_participants on public.profiles;
create policy profiles_read_mentorship_participants
on public.profiles for select to authenticated
using (
  exists (
    select 1 from public.mentorship_enrollments e
    where (
      (e.student_id = public.profiles.id and e.mentor_id = (select auth.uid()))
      or
      (e.mentor_id = public.profiles.id and e.student_id = (select auth.uid()))
    )
  )
);

-- 2) Calendário semanal individual do aluno.
create table if not exists public.mentorship_study_schedule_items (
  id uuid primary key default gen_random_uuid(),
  enrollment_id uuid not null references public.mentorship_enrollments(id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  starts_at time not null,
  ends_at time not null,
  subject text not null check (char_length(subject) between 1 and 100),
  activity text,
  notes text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index if not exists mentorship_study_schedule_enrollment_idx
  on public.mentorship_study_schedule_items(enrollment_id, weekday, starts_at);
alter table public.mentorship_study_schedule_items enable row level security;

drop policy if exists mentorship_schedule_participants_read on public.mentorship_study_schedule_items;
create policy mentorship_schedule_participants_read
on public.mentorship_study_schedule_items for select to authenticated
using (
  exists (
    select 1 from public.mentorship_enrollments e
    where e.id = enrollment_id
      and (e.student_id = (select auth.uid()) or e.mentor_id = (select auth.uid()) or public.is_admin())
  )
);
drop policy if exists mentorship_schedule_mentor_manage on public.mentorship_study_schedule_items;
create policy mentorship_schedule_mentor_manage
on public.mentorship_study_schedule_items for all to authenticated
using (
  exists (select 1 from public.mentorship_enrollments e
    where e.id = enrollment_id and (e.mentor_id = (select auth.uid()) or public.is_admin()))
)
with check (
  exists (select 1 from public.mentorship_enrollments e
    where e.id = enrollment_id and (e.mentor_id = (select auth.uid()) or public.is_admin()))
);
grant select, insert, update, delete on public.mentorship_study_schedule_items to authenticated;

create or replace function public.mentor_save_student_weekly_schedule(
  target_enrollment_id uuid,
  target_entries jsonb
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare item jsonb; total integer;
begin
  if auth.uid() is null or not exists (
    select 1 from public.mentorship_enrollments e
    where e.id = target_enrollment_id
      and (e.mentor_id = auth.uid() or public.is_admin())
  ) then
    raise exception 'Você não tem permissão para editar este planejamento.';
  end if;
  if jsonb_typeof(target_entries) is distinct from 'array' then
    raise exception 'A lista de horários é inválida.';
  end if;
  total := jsonb_array_length(target_entries);
  if total > 238 then raise exception 'O calendário excede o limite de horários.'; end if;

  for item in select value from jsonb_array_elements(target_entries) loop
    if coalesce(item->>'weekday','') !~ '^[0-6]$'
      or coalesce(item->>'starts_at','') !~ '^([01][0-9]|2[0-3]):(00|30)$'
      or coalesce(item->>'ends_at','') !~ '^([01][0-9]|2[0-3]):(00|30)$'
      or char_length(trim(coalesce(item->>'subject',''))) not between 1 and 100
      or (item->>'ends_at')::time <= (item->>'starts_at')::time then
      raise exception 'Confira o dia, horário e disciplina de cada atividade.';
    end if;
  end loop;

  if exists (
    select 1
    from jsonb_array_elements(target_entries) with ordinality a(value,n)
    join jsonb_array_elements(target_entries) with ordinality b(value,n) on a.n < b.n
    where (a.value->>'weekday')::smallint = (b.value->>'weekday')::smallint
      and (a.value->>'starts_at')::time < (b.value->>'ends_at')::time
      and (b.value->>'starts_at')::time < (a.value->>'ends_at')::time
  ) then raise exception 'Existem atividades sobrepostas no mesmo dia.'; end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(target_enrollment_id::text, 8733));
  delete from public.mentorship_study_schedule_items where enrollment_id = target_enrollment_id;
  insert into public.mentorship_study_schedule_items(
    enrollment_id, weekday, starts_at, ends_at, subject, activity, notes, created_by
  )
  select target_enrollment_id, (x->>'weekday')::smallint, (x->>'starts_at')::time,
    (x->>'ends_at')::time, trim(x->>'subject'), nullif(trim(x->>'activity'), ''),
    nullif(trim(x->>'notes'), ''), auth.uid()
  from jsonb_array_elements(target_entries) x;
  return total;
end;
$$;
revoke all on function public.mentor_save_student_weekly_schedule(uuid,jsonb) from public, anon;
grant execute on function public.mentor_save_student_weekly_schedule(uuid,jsonb) to authenticated;

-- 3) Metas vencidas: status persistente e rotina diária quando pg_cron estiver disponível.
alter table public.mentorship_goals drop constraint if exists mentorship_goals_status_check;
alter table public.mentorship_goals
  add constraint mentorship_goals_status_check
  check (status in ('pending','in_progress','completed','not_completed'));

create or replace function public.expire_overdue_mentorship_goals()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare changed integer;
begin
  update public.mentorship_goals
  set status = 'not_completed', updated_at = now()
  where due_date < (now() at time zone 'America/Recife')::date
    and status in ('pending','in_progress');
  get diagnostics changed = row_count;
  return changed;
end;
$$;
revoke all on function public.expire_overdue_mentorship_goals() from public, anon;
grant execute on function public.expire_overdue_mentorship_goals() to authenticated;

do $$
begin
  if to_regnamespace('cron') is not null then
    execute $q$
      select cron.schedule(
        'expire-overdue-mentorship-goals',
        '10 3 * * *',
        'select public.expire_overdue_mentorship_goals()'
      )
      where not exists (
        select 1 from cron.job where jobname = 'expire-overdue-mentorship-goals'
      )
    $q$;
  end if;
exception when others then
  raise notice 'Agendamento diário de metas não foi configurado; a aplicação executará a rotina ao abrir os painéis: %', sqlerrm;
end;
$$;

-- 4) Alertas de regressão. Somente nota anterior/atual e tipo de avaliação.
create table if not exists public.mentorship_performance_alerts (
  id uuid primary key default gen_random_uuid(),
  enrollment_id uuid not null references public.mentorship_enrollments(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  source_type text not null check (source_type in ('essay','simulado')),
  source_id uuid not null,
  previous_score numeric(7,2) not null,
  current_score numeric(7,2) not null,
  difference numeric(7,2) not null,
  created_at timestamptz not null default now(),
  unique(enrollment_id, source_type, source_id)
);
create index if not exists mentorship_performance_alerts_enrollment_idx
  on public.mentorship_performance_alerts(enrollment_id, created_at desc);
alter table public.mentorship_performance_alerts enable row level security;
drop policy if exists mentorship_performance_alerts_mentor_read on public.mentorship_performance_alerts;
create policy mentorship_performance_alerts_mentor_read
on public.mentorship_performance_alerts for select to authenticated
using (
  public.is_admin() or exists (
    select 1 from public.mentorship_enrollments e
    where e.id = enrollment_id and e.mentor_id = (select auth.uid())
  )
);
grant select on public.mentorship_performance_alerts to authenticated;

create or replace function public.detect_mentorship_essay_regression()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare sid uuid; previous numeric(7,2);
begin
  if new.status <> 'completed' or new.score is null then return new; end if;
  select e.student_id into sid from public.essays e where e.id = new.essay_id;
  select c.score into previous
  from public.essay_corrections c
  join public.essays e on e.id = c.essay_id
  where e.student_id = sid and c.id <> new.id
    and c.status = 'completed' and c.score is not null
  order by c.completed_at desc nulls last, c.created_at desc
  limit 1;
  if previous is not null and new.score < previous then
    insert into public.mentorship_performance_alerts(
      enrollment_id, student_id, source_type, source_id, previous_score, current_score, difference
    )
    select m.id, sid, 'essay', new.id, previous, new.score, new.score - previous
    from public.mentorship_enrollments m
    where m.student_id = sid and m.status = 'active' and m.mentor_id is not null
    on conflict (enrollment_id, source_type, source_id) do update
      set previous_score=excluded.previous_score,
          current_score=excluded.current_score,
          difference=excluded.difference;
  end if;
  return new;
end;
$$;

drop trigger if exists mentorship_essay_regression_alert on public.essay_corrections;
create trigger mentorship_essay_regression_alert
after insert or update of status, score on public.essay_corrections
for each row execute function public.detect_mentorship_essay_regression();

create or replace function public.detect_mentorship_simulado_regression()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare previous integer;
begin
  if new.status <> 'completed' or new.score is null then return new; end if;
  select b.score into previous
  from public.accompaniment_bookings b
  where b.student_id = new.student_id and b.id <> new.id
    and b.status = 'completed' and b.score is not null
  order by b.updated_at desc, b.created_at desc
  limit 1;
  if previous is not null and new.score < previous then
    insert into public.mentorship_performance_alerts(
      enrollment_id, student_id, source_type, source_id, previous_score, current_score, difference
    )
    select m.id, new.student_id, 'simulado', new.id, previous, new.score, new.score - previous
    from public.mentorship_enrollments m
    where m.student_id = new.student_id and m.status = 'active' and m.mentor_id is not null
    on conflict (enrollment_id, source_type, source_id) do update
      set previous_score=excluded.previous_score,
          current_score=excluded.current_score,
          difference=excluded.difference;
  end if;
  return new;
end;
$$;

drop trigger if exists mentorship_simulado_regression_alert on public.accompaniment_bookings;
create trigger mentorship_simulado_regression_alert
after insert or update of status, score on public.accompaniment_bookings
for each row execute function public.detect_mentorship_simulado_regression();

-- RPC retorna apenas nota/devolutiva. Nunca retorna texto da redação ou arquivo do simulado.
create or replace function public.mentor_get_student_performance(target_enrollment_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare result jsonb;
begin
  if auth.uid() is null or not exists (
    select 1 from public.mentorship_enrollments e
    where e.id = target_enrollment_id
      and (e.mentor_id = auth.uid() or public.is_admin())
  ) then
    raise exception 'Você não tem permissão para consultar este desempenho.';
  end if;

  select jsonb_build_object(
    'essays', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id, 'title', es.title, 'score', c.score,
        'feedback', c.general_feedback, 'completed_at', c.completed_at
      ) order by c.completed_at desc nulls last, c.created_at desc)
      from public.essay_corrections c
      join public.essays es on es.id = c.essay_id
      join public.mentorship_enrollments en on en.student_id = es.student_id
      where en.id = target_enrollment_id and c.status = 'completed'
    ), '[]'::jsonb),
    'simulados', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', b.id, 'score', b.score, 'feedback', b.monitor_feedback,
        'created_at', b.created_at, 'status', b.status
      ) order by b.created_at desc)
      from public.accompaniment_bookings b
      join public.mentorship_enrollments en on en.student_id = b.student_id
      where en.id = target_enrollment_id and b.status = 'completed'
        and (b.score is not null or b.monitor_feedback is not null)
    ), '[]'::jsonb),
    'alerts', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id, 'source_type', a.source_type, 'previous_score', a.previous_score,
        'current_score', a.current_score, 'difference', a.difference, 'created_at', a.created_at
      ) order by a.created_at desc)
      from public.mentorship_performance_alerts a
      where a.enrollment_id = target_enrollment_id
    ), '[]'::jsonb)
  ) into result;
  return result;
end;
$$;
revoke all on function public.mentor_get_student_performance(uuid) from public, anon;
grant execute on function public.mentor_get_student_performance(uuid) to authenticated;

commit;
