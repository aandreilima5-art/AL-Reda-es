begin;
-- An approval explicitly freezes all non-correction productivity. Do not invalidate
-- a prior approved amount just because a mentor assignment or future rate changes.
create or replace function public.finance_confirm_consolidated(p_obligation uuid,p_paid_at timestamptz,p_reference text,p_actor uuid)
returns void language plpgsql security invoker set search_path='' as $$
declare o public.finance_monthly_obligations%rowtype; p public.finance_people%rowtype; a jsonb;
begin
 perform pg_advisory_xact_lock(204902::bigint);
 if not exists(select 1 from public.profiles where id=p_actor and role='admin') then raise exception 'Sem autorização'; end if;
 if p_paid_at is null or p_paid_at>now() or length(coalesce(p_reference,''))>160 then raise exception 'Data ou referência inválida'; end if;
 select * into o from public.finance_monthly_obligations where id=p_obligation for update;
 if not found or o.paid_at is not null then raise exception 'Pagamento indisponível'; end if;
 if o.kind='salary' then
  select * into p from public.finance_people where id=o.person_id for update;
  a:=public.finance_productivity(p.id,o.period);
  if o.approved_at is null and (p.has_productivity or (a->>'pending_corrections')::bigint>0) then raise exception 'Aprove a produtividade antes de pagar'; end if;
  if o.approved_at is not null and p.profile_id is distinct from (o.productivity_snapshot->>'profile_id')::uuid then raise exception 'Vínculo alterado. Reabra e confira a folha'; end if;
  if o.approved_at is not null and (a->>'pending_corrections')::bigint>0 and not exists(select 1 from public.finance_monthly_closings c where c.period=o.period) then raise exception 'Novas correções. Reabra e confira a folha'; end if;
  update public.corrector_earnings set paid_at=p_paid_at,paid_by=p_actor,payment_reference=nullif(btrim(p_reference),'') where payroll_obligation_id=o.id and paid_at is null;
 end if;
 update public.finance_monthly_obligations set paid_at=p_paid_at,paid_by=p_actor,payment_reference=nullif(btrim(p_reference),'') where id=o.id;
end; $$;
revoke all on function public.finance_confirm_consolidated(uuid,timestamptz,text,uuid) from public,anon,authenticated;
grant execute on function public.finance_confirm_consolidated(uuid,timestamptz,text,uuid) to service_role;

create or replace function public.finance_save_payroll_settings(p_person uuid,p_profile uuid,p_has_productivity boolean,p_mentor numeric,p_monitoring numeric,p_doubt numeric,p_interactive numeric,p_performance numeric,p_actor uuid)
returns void language plpgsql security invoker set search_path='' as $$
declare p public.finance_people%rowtype;
begin
 perform pg_advisory_xact_lock(204902::bigint);
 if not exists(select 1 from public.profiles where id=p_actor and role='admin') then raise exception 'Sem autorização'; end if;
 select * into p from public.finance_people where id=p_person and person_kind<>'partner' for update;
 if not found then raise exception 'Colaborador inválido'; end if;
 if p_profile is distinct from p.profile_id and exists(select 1 from public.finance_monthly_obligations o where o.person_id=p_person and o.kind='salary' and o.approved_at is not null and o.paid_at is null) then raise exception 'Reabra ou pague as folhas já aprovadas antes de alterar a conta'; end if;
 if p_has_productivity is null or not coalesce(p_mentor between 0 and 1000000 and p_monitoring between 0 and 1000000 and p_doubt between 0 and 1000000 and p_interactive between 0 and 1000000 and p_performance between 0 and 1000000,false) then raise exception 'Tarifas inválidas'; end if;
 update public.finance_people set profile_id=p_profile,has_productivity=p_has_productivity,mentor_rate=p_mentor,monitoring_rate=p_monitoring,doubt_rate=p_doubt,interactive_rate=p_interactive,performance_rate=p_performance,updated_at=now() where id=p_person;
end; $$;
revoke all on function public.finance_save_payroll_settings(uuid,uuid,boolean,numeric,numeric,numeric,numeric,numeric,uuid) from public,anon,authenticated;
grant execute on function public.finance_save_payroll_settings(uuid,uuid,boolean,numeric,numeric,numeric,numeric,numeric,uuid) to service_role;
commit;
