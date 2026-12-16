-- Keep mentor-correctors consistent with the enabled corrector profile used by the UI.
begin;

create or replace function public.corrector_set_monitoring_slot(
  slot_start timestamptz,
  make_available boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  slot_id uuid;
  actor uuid := (select auth.uid());
begin
  if actor is null or not exists (
    select 1
    from public.profiles p
    join public.corrector_profiles cp on cp.profile_id = p.id
    where p.id = actor
      and p.role in ('corrector'::public.app_role, 'mentor'::public.app_role)
      and cp.is_enabled = true
  ) then
    raise exception 'Apenas corretores e mentores com perfil de correção habilitado podem alterar a agenda de monitoria.';
  end if;

  if slot_start is null
     or extract(minute from slot_start)::integer not in (0, 30)
     or extract(second from slot_start) <> 0 then
    raise exception 'O horário deve começar em um bloco de 30 minutos.';
  end if;
  if slot_start <= now() then
    raise exception 'Só é possível liberar horários futuros.';
  end if;

  if make_available then
    insert into public.monitoring_availability_slots(starts_at, ends_at, created_by)
    values (slot_start, slot_start + interval '30 minutes', actor)
    on conflict (starts_at) do update
      set status = 'available'
    where public.monitoring_availability_slots.status = 'available'
      and public.monitoring_availability_slots.created_by = actor
    returning id into slot_id;

    if slot_id is null then
      raise exception 'Esse horário já está reservado ou pertence a outro corretor.';
    end if;
  else
    delete from public.monitoring_availability_slots
    where starts_at = slot_start
      and status = 'available'
      and created_by = actor
    returning id into slot_id;

    if slot_id is null and exists (
      select 1
      from public.monitoring_availability_slots
      where starts_at = slot_start
        and status = 'booked'
    ) then
      raise exception 'Esse horário já está reservado e não pode ser bloqueado.';
    end if;
  end if;

  return slot_id;
end;
$$;

revoke all on function public.corrector_set_monitoring_slot(timestamptz,boolean) from public, anon;
grant execute on function public.corrector_set_monitoring_slot(timestamptz,boolean) to authenticated;

commit;
