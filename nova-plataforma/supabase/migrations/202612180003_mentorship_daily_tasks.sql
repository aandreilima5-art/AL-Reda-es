begin;

create table if not exists public.mentorship_daily_tasks (
 id uuid primary key default gen_random_uuid(),
 enrollment_id uuid not null references public.mentorship_enrollments(id) on delete cascade,
 weekday smallint not null check (weekday between 0 and 6),
 title text not null check (char_length(trim(title)) between 1 and 240),
 details text,
 status text not null default 'pending' check (status in ('pending','completed')),
 created_by uuid references public.profiles(id) on delete set null,
 completed_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists mentorship_daily_tasks_enrollment_day_idx
 on public.mentorship_daily_tasks(enrollment_id,weekday,created_at);

alter table public.mentorship_daily_tasks enable row level security;
drop policy if exists mentorship_daily_tasks_participants_read on public.mentorship_daily_tasks;
create policy mentorship_daily_tasks_participants_read
on public.mentorship_daily_tasks for select to authenticated
using (
 exists (
  select 1 from public.mentorship_enrollments e
  where e.id=enrollment_id
   and (e.student_id=(select auth.uid()) or e.mentor_id=(select auth.uid()) or public.is_admin())
 )
);
drop policy if exists mentorship_daily_tasks_mentor_manage on public.mentorship_daily_tasks;
create policy mentorship_daily_tasks_mentor_manage
on public.mentorship_daily_tasks for all to authenticated
using (
 exists (select 1 from public.mentorship_enrollments e
  where e.id=enrollment_id and (e.mentor_id=(select auth.uid()) or public.is_admin()))
)
with check (
 exists (select 1 from public.mentorship_enrollments e
  where e.id=enrollment_id and (e.mentor_id=(select auth.uid()) or public.is_admin()))
);
grant select,insert,update,delete on public.mentorship_daily_tasks to authenticated;

create or replace function public.mentor_save_student_daily_tasks(
 target_enrollment_id uuid,
 target_tasks jsonb
)
returns integer
language plpgsql
security definer
set search_path=''
as $$
declare item jsonb; total integer;
begin
 if auth.uid() is null or not exists (
  select 1 from public.mentorship_enrollments e
  where e.id=target_enrollment_id and (e.mentor_id=auth.uid() or public.is_admin())
 ) then raise exception 'Você não tem permissão para editar as atividades deste aluno.'; end if;
 if jsonb_typeof(target_tasks) is distinct from 'array' then raise exception 'A lista de atividades é inválida.'; end if;
 total:=jsonb_array_length(target_tasks);
 if total>200 then raise exception 'O limite é de 200 atividades por aluno.'; end if;
 for item in select value from jsonb_array_elements(target_tasks) loop
  if coalesce(item->>'weekday','') !~ '^[0-6]$'
   or char_length(trim(coalesce(item->>'title',''))) not between 1 and 240 then
   raise exception 'Confira o dia e o texto de cada atividade.';
  end if;
 end loop;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(target_enrollment_id::text,8734));
 delete from public.mentorship_daily_tasks where enrollment_id=target_enrollment_id;
 insert into public.mentorship_daily_tasks(enrollment_id,weekday,title,details,status,created_by)
 select target_enrollment_id,(x->>'weekday')::smallint,trim(x->>'title'),
  nullif(trim(x->>'details'),''),'pending',auth.uid()
 from jsonb_array_elements(target_tasks) x;
 return total;
end;
$$;
revoke all on function public.mentor_save_student_daily_tasks(uuid,jsonb) from public,anon;
grant execute on function public.mentor_save_student_daily_tasks(uuid,jsonb) to authenticated;

create or replace function public.student_update_daily_task_status(target_task_id uuid,target_status text)
returns void
language plpgsql
security definer
set search_path=''
as $$
begin
 if target_status not in ('pending','completed') then raise exception 'Situação inválida.'; end if;
 update public.mentorship_daily_tasks t
 set status=target_status,
  completed_at=case when target_status='completed' then now() else null end,
  updated_at=now()
 where t.id=target_task_id
  and exists (
   select 1 from public.mentorship_enrollments e
   where e.id=t.enrollment_id and e.student_id=auth.uid() and e.status='active'
  );
 if not found then raise exception 'Atividade não encontrada ou sem permissão.'; end if;
end;
$$;
revoke all on function public.student_update_daily_task_status(uuid,text) from public,anon;
grant execute on function public.student_update_daily_task_status(uuid,text) to authenticated;

commit;
