-- Move weekly monitoria availability management to the corrector.
begin;

-- Authenticated users need SELECT privilege in addition to an RLS policy.
grant select on public.monitoring_availability_slots to authenticated;
grant select on public.monitoring_credit_transactions to authenticated;

drop policy if exists monitoring_slots_read_authenticated on public.monitoring_availability_slots;
create policy monitoring_slots_read_authenticated
on public.monitoring_availability_slots for select to authenticated
using (
  status = 'available'
  or public.is_admin()
  or created_by = (select auth.uid())
);

drop policy if exists monitoring_slots_admin_insert on public.monitoring_availability_slots;
drop policy if exists monitoring_slots_admin_update on public.monitoring_availability_slots;
drop policy if exists monitoring_slots_admin_delete on public.monitoring_availability_slots;

create or replace function public.corrector_set_monitoring_slot(
  slot_start timestamptz,
  make_available boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare slot_id uuid; actor uuid;
begin
  actor := auth.uid();
  if actor is null or not exists (
    select 1 from public.profiles
    where id = actor and role = 'corrector'::public.app_role
  ) then
    raise exception 'Apenas corretores podem alterar a agenda de monitoria.';
  end if;
  if slot_start is null or extract(minute from slot_start)::integer not in (0,30)
     or extract(second from slot_start) <> 0 then
    raise exception 'O horário deve começar em um bloco de 30 minutos.';
  end if;
  if slot_start <= now() then raise exception 'Só é possível liberar horários futuros.'; end if;

  if make_available then
    insert into public.monitoring_availability_slots(starts_at, ends_at, created_by)
    values (slot_start, slot_start + interval '30 minutes', actor)
    on conflict (starts_at) do update set
      status = 'available'
    where public.monitoring_availability_slots.status = 'available'
      and public.monitoring_availability_slots.created_by = actor
    returning id into slot_id;
    if slot_id is null then raise exception 'Esse horário já está reservado ou pertence a outro corretor.'; end if;
  else
    delete from public.monitoring_availability_slots
    where starts_at = slot_start and status = 'available' and created_by = actor
    returning id into slot_id;
    if slot_id is null and exists (
      select 1 from public.monitoring_availability_slots
      where starts_at = slot_start and status = 'booked'
    ) then raise exception 'Esse horário já está reservado e não pode ser bloqueado.'; end if;
  end if;
  return slot_id;
end;
$$;

revoke all on function public.corrector_set_monitoring_slot(timestamptz,boolean) from public, anon;
grant execute on function public.corrector_set_monitoring_slot(timestamptz,boolean) to authenticated;

commit;
