-- Read-only, month-bounded activity aggregates; the attempts table remains private.
create schema if not exists qb_internal;
revoke all on schema qb_internal from public, anon, authenticated;
grant usage on schema qb_internal to authenticated;

create index if not exists qb_attempts_activity_idx
on public.qb_attempts(user_id,created_at,question_id)
where outcome in ('correct','wrong','discursive');

create or replace function qb_internal.activity_month(p_month date)
returns table(day date,question_count integer)
language plpgsql stable security definer set search_path=''
as $$
declare lower_bound timestamptz;
declare upper_bound timestamptz;
begin
 if auth.uid() is null or not coalesce(public.qb_access(),false) then
   raise exception 'Acesso negado.' using errcode='42501';
 end if;
 if p_month is null or p_month < date '2000-01-01'
    or extract(day from p_month) <> 1
    or p_month > date_trunc('month', now() at time zone 'America/Recife')::date then
   raise exception 'Mês inválido.' using errcode='22023';
 end if;
 lower_bound := p_month::timestamp at time zone 'America/Recife';
 upper_bound := (p_month + interval '1 month') at time zone 'America/Recife';
 return query
 select (a.created_at at time zone 'America/Recife')::date,
        count(distinct a.question_id)::integer
 from public.qb_attempts a
 where a.user_id = auth.uid()
   and a.created_at >= lower_bound and a.created_at < upper_bound
   and a.outcome in ('correct','wrong','discursive')
 group by 1 order by 1;
end;
$$;
revoke all on function qb_internal.activity_month(date) from public, anon, authenticated;
grant execute on function qb_internal.activity_month(date) to authenticated;

-- The exposed RPC uses invoker privileges; the protected helper returns only
-- counts for the current authenticated account, never answers or other IDs.
create or replace function public.qb_activity_month(p_month date)
returns table(day date,question_count integer)
language sql stable security invoker set search_path=''
as $$
 select * from qb_internal.activity_month(p_month);
$$;
revoke all on function public.qb_activity_month(date) from public, anon, authenticated;
grant execute on function public.qb_activity_month(date) to authenticated;
notify pgrst, 'reload schema';
