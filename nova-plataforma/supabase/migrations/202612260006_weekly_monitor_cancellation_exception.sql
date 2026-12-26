-- A monitor cancelling a date explicitly should not have it reopened by recurrence.
create function public.essay_monitor_keep_cancelled_date() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if old.status='booked' and new.status='cancelled' and new.created_by is not null
 and coalesce(new.cancellation_reason,'') not in ('Cancelada pelo aluno','Reagendada pelo aluno')
 and exists(select 1 from public.essay_monitor_weekly_slots w where w.monitor_id=new.created_by
 and w.weekday=extract(isodow from new.starts_at at time zone 'America/Recife')
 and w.minute=extract(hour from new.starts_at at time zone 'America/Recife')*60+extract(minute from new.starts_at at time zone 'America/Recife')) then
  insert into public.essay_monitor_weekly_exceptions(monitor_id,starts_at) values(new.created_by,new.starts_at) on conflict do nothing;
 end if;
 return new;
end; $$;
revoke all on function public.essay_monitor_keep_cancelled_date() from public,anon,authenticated;
create trigger essay_monitor_keep_cancelled_date after update of status on public.monitoring_availability_slots for each row execute function public.essay_monitor_keep_cancelled_date();
