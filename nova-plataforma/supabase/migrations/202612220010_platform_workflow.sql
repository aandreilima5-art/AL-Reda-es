begin;

-- Permanent weekly commitments; only missed occurrences survive week rollover.
alter table public.mentorship_daily_tasks
 add column if not exists time_period text not null default 'anytime' check(time_period in ('anytime','morning','afternoon','evening')),
 add column if not exists checklist_week date not null default (date_trunc('week',now() at time zone 'America/Recife')::date);
update public.mentorship_daily_tasks set status='pending',completed_at=null
 where status='completed' and (completed_at is null or completed_at < (checklist_week::timestamp at time zone 'America/Recife'));
create table if not exists public.mentorship_missed_commitments (
 id uuid primary key default gen_random_uuid(),
 enrollment_id uuid not null references public.mentorship_enrollments(id) on delete cascade,
 task_id uuid not null,
 due_day date not null,
 title text not null,
 details text,
 time_period text not null,
 unique(task_id,due_day)
);
alter table public.mentorship_missed_commitments enable row level security;
create policy missed_commitments_professional_read on public.mentorship_missed_commitments for select to authenticated
 using(exists(select 1 from public.mentorship_enrollments e where e.id=enrollment_id and (e.mentor_id=auth.uid() or public.is_admin())));
grant select on public.mentorship_missed_commitments to authenticated;
revoke insert,update,delete on public.mentorship_daily_tasks from authenticated;

-- Materialize missed commitments on next access, without storing completed history.
create or replace function public.rollover_mentorship_commitments(target_enrollment_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare wk date:=date_trunc('week',now() at time zone 'America/Recife')::date; t record;
begin
 if auth.uid() is null or not exists(select 1 from public.mentorship_enrollments e where e.id=target_enrollment_id and (e.student_id=auth.uid() or e.mentor_id=auth.uid() or public.is_admin())) then
  raise exception 'Sem acesso a estes compromissos.';
 end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(target_enrollment_id::text,8734));
 for t in select d.*,e.starts_at enrollment_start,e.ends_at enrollment_end,e.status enrollment_status from public.mentorship_daily_tasks d join public.mentorship_enrollments e on e.id=d.enrollment_id where d.enrollment_id=target_enrollment_id and d.checklist_week<wk loop
  if t.enrollment_status='active' then
   insert into public.mentorship_missed_commitments(enrollment_id,task_id,due_day,title,details,time_period)
   select t.enrollment_id,t.id,g::date+((t.weekday+6)%7),t.title,t.details,t.time_period
   from generate_series(t.checklist_week::timestamp,(wk-7)::timestamp,interval '7 days') g
   where not (g::date=t.checklist_week and t.status='completed')
    and g::date+((t.weekday+6)%7)>=greatest((t.created_at at time zone 'America/Recife')::date,coalesce((t.enrollment_start::timestamptz at time zone 'America/Recife')::date,'-infinity'::date))
    and g::date+((t.weekday+6)%7)<=coalesce((t.enrollment_end::timestamptz at time zone 'America/Recife')::date,'infinity'::date)
   on conflict(task_id,due_day) do nothing;
  end if;
  update public.mentorship_daily_tasks set checklist_week=wk,status='pending',completed_at=null where id=t.id;
 end loop;
end; $$;
revoke all on function public.rollover_mentorship_commitments(uuid) from public,anon;
grant execute on function public.rollover_mentorship_commitments(uuid) to authenticated;

create or replace function public.mentor_save_student_daily_tasks(target_enrollment_id uuid,target_tasks jsonb)
returns integer language plpgsql security definer set search_path='' as $$
declare item jsonb; task_id uuid; keep_ids uuid[]:='{}'; total integer; existing public.mentorship_daily_tasks%rowtype;
begin
 if auth.uid() is null or not exists(select 1 from public.mentorship_enrollments e where e.id=target_enrollment_id and (e.mentor_id=auth.uid() or public.is_admin())) then raise exception 'Sem permissão para editar estes compromissos.'; end if;
 if jsonb_typeof(target_tasks) is distinct from 'array' then raise exception 'Lista inválida.'; end if;
 total:=jsonb_array_length(target_tasks);
 if total>200 then raise exception 'Limite de 200 compromissos.'; end if;
 perform public.rollover_mentorship_commitments(target_enrollment_id);
 for item in select value from jsonb_array_elements(target_tasks) loop
  if coalesce(item->>'weekday','') !~ '^[0-6]$' or char_length(trim(coalesce(item->>'title',''))) not between 1 and 240 or coalesce(item->>'time_period','anytime') not in ('anytime','morning','afternoon','evening') then raise exception 'Confira dia, turno e título.'; end if;
  task_id:=nullif(item->>'id','')::uuid;
  if task_id is not null then
   select * into existing from public.mentorship_daily_tasks where id=task_id and enrollment_id=target_enrollment_id;
   if not found or task_id=any(keep_ids) then raise exception 'Compromisso inválido ou duplicado.'; end if;
   -- Changing the commitment replaces it; unchanged ones preserve the current week's marks.
   if existing.weekday<>(item->>'weekday')::smallint or existing.title<>trim(item->>'title') or existing.details is distinct from nullif(trim(item->>'details'),'') or existing.time_period<>coalesce(item->>'time_period','anytime') then task_id:=null; end if;
  end if;
  if task_id is null then
   insert into public.mentorship_daily_tasks(enrollment_id,weekday,title,details,time_period,created_by)
   values(target_enrollment_id,(item->>'weekday')::smallint,trim(item->>'title'),nullif(trim(item->>'details'),''),coalesce(item->>'time_period','anytime'),auth.uid()) returning id into task_id;
  end if;
  keep_ids:=array_append(keep_ids,task_id);
 end loop;
 delete from public.mentorship_daily_tasks where enrollment_id=target_enrollment_id and not(id=any(keep_ids));
 return total;
end; $$;

create or replace function public.student_update_daily_task_status(target_task_id uuid,target_status text)
returns void language plpgsql security definer set search_path='' as $$
declare eid uuid;
begin
 if target_status is null or target_status not in ('pending','completed') then raise exception 'Situação inválida.'; end if;
 select t.enrollment_id into eid from public.mentorship_daily_tasks t join public.mentorship_enrollments e on e.id=t.enrollment_id where t.id=target_task_id and e.student_id=auth.uid() and e.status='active';
 if not found then raise exception 'Compromisso não encontrado ou sem permissão.'; end if;
 perform public.rollover_mentorship_commitments(eid);
 update public.mentorship_daily_tasks set status=target_status,completed_at=case when target_status='completed' then now() else null end,updated_at=now() where id=target_task_id and enrollment_id=eid;
 if not found then raise exception 'Compromisso não encontrado.'; end if;
end; $$;

-- All calendar changes commit together; existing single-slot RPC protects reservations.
create or replace function public.corrector_set_monitoring_slots_batch(target_changes jsonb)
returns integer language plpgsql security definer set search_path='' as $$
declare x jsonb; total integer;
begin
 if jsonb_typeof(target_changes) is distinct from 'array' then raise exception 'Lista de horários inválida.'; end if;
 total:=jsonb_array_length(target_changes);
 if total>238 then raise exception 'Selecione no máximo uma semana por vez.'; end if;
 for x in select value from jsonb_array_elements(target_changes) order by (value->>'startsAt')::timestamptz loop
  if jsonb_typeof(x->'available') is distinct from 'boolean' or x->>'startsAt' is null then raise exception 'Horário inválido.'; end if;
  perform public.corrector_set_monitoring_slot((x->>'startsAt')::timestamptz,(x->>'available')::boolean);
 end loop;
 return total;
end; $$;
revoke all on function public.corrector_set_monitoring_slots_batch(jsonb) from public,anon;
grant execute on function public.corrector_set_monitoring_slots_batch(jsonb) to authenticated;

-- A new video correction debits both wallets, atomically. Rescheduling keeps
-- its original debit. A legacy reservation is never charged retroactively.
create or replace function public.monitoring_essay_credit_guard()
returns trigger language plpgsql security definer set search_path='' as $$
declare token uuid; student uuid;
begin
 if new.status='booked' and (tg_op='INSERT' or old.status<>'booked') then
  student:=new.booked_by; token:=coalesce(new.booking_token,new.id);
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(student::text,3));
  if not exists(select 1 from public.monitoring_availability_slots s where s.id<>new.id and s.status='booked' and s.booked_by=student and coalesce(s.booking_token,s.id)=token) then
   if (select coalesce(sum(amount_delta),0) from public.essay_credit_transactions where student_id=student)<1 then raise exception 'Crédito de correção de redação insuficiente.'; end if;
   insert into public.essay_credit_transactions(student_id,transaction_type,amount_delta,description,idempotency_key,created_by)
   values(student,'debit',-1,'Correção de redação por monitoria','monitoring-essay-debit:'||token,auth.uid());
  end if;
 elsif tg_op='UPDATE' and old.status='booked' and new.status='cancelled' and old.starts_at>now() then
  student:=old.booked_by; token:=coalesce(old.booking_token,old.id);
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(student::text,3));
  if exists(select 1 from public.essay_credit_transactions where student_id=student and idempotency_key='monitoring-essay-debit:'||token and amount_delta=-1)
  and not exists(select 1 from public.monitoring_availability_slots s where s.id<>old.id and s.status='booked' and s.booked_by=student and coalesce(s.booking_token,s.id)=token) then
   insert into public.essay_credit_transactions(student_id,transaction_type,amount_delta,description,idempotency_key,created_by)
   values(student,'refund',1,'Estorno da correção por monitoria cancelada','monitoring-essay-refund:'||token,auth.uid()) on conflict(idempotency_key) do nothing;
  end if;
 end if;
 return new;
end; $$;
revoke all on function public.monitoring_essay_credit_guard() from public,anon,authenticated;
drop trigger if exists monitoring_essay_credit_guard on public.monitoring_availability_slots;
create trigger monitoring_essay_credit_guard before insert or update of status on public.monitoring_availability_slots for each row execute function public.monitoring_essay_credit_guard();

-- Private, paginated ledger covering all six credit wallets.
create or replace function public.student_credit_ledger(target_offset integer default 0)
returns table(kind text,id uuid,amount_delta integer,description text,created_at timestamptz)
language sql stable security definer set search_path='' as $$
 select * from (
 select 'essay'::text kind,id,amount_delta,description,created_at from public.essay_credit_transactions where student_id=auth.uid()
 union all select 'monitoring',id,amount_delta,description,created_at from public.monitoring_wallet_transactions where student_id=auth.uid()
 union all select 'mentorship',id,amount_delta,description,created_at from public.mentorship_credit_transactions where student_id=auth.uid()
 union all select 'simulado',id,amount_delta,description,created_at from public.accompaniment_wallet_transactions where student_id=auth.uid()
 union all select 'lesson',id,amount_delta,description,created_at from public.private_lesson_wallet_transactions where student_id=auth.uid()
 union all select 'interactive',id,amount_delta,description,created_at from public.interactive_monitoring_wallet_transactions where student_id=auth.uid()
 ) l order by l.created_at desc,l.id desc limit 51 offset greatest(0,coalesce(target_offset,0));
$$;
create or replace function public.student_credit_balances()
returns table(kind text,balance bigint)
language sql stable security definer set search_path='' as $$
 select 'essay'::text,coalesce(sum(amount_delta),0) from public.essay_credit_transactions where student_id=auth.uid()
 union all select 'monitoring',coalesce(sum(amount_delta),0) from public.monitoring_wallet_transactions where student_id=auth.uid()
 union all select 'mentorship',coalesce(sum(amount_delta),0) from public.mentorship_credit_transactions where student_id=auth.uid()
 union all select 'simulado',coalesce(sum(amount_delta),0) from public.accompaniment_wallet_transactions where student_id=auth.uid()
 union all select 'lesson',coalesce(sum(amount_delta),0) from public.private_lesson_wallet_transactions where student_id=auth.uid()
 union all select 'interactive',coalesce(sum(amount_delta),0) from public.interactive_monitoring_wallet_transactions where student_id=auth.uid();
$$;
revoke all on function public.student_credit_ledger(integer),public.student_credit_balances() from public,anon;
grant execute on function public.student_credit_ledger(integer),public.student_credit_balances() to authenticated;
commit;
