-- Let an enabled monitor send a private in-app message to a student with an active booking.
begin;

create or replace function public.send_monitoring_student_message(
  target_slot_id uuid,
  message_text text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  recipient uuid;
  slot_row public.monitoring_availability_slots%rowtype;
  notification_id uuid;
  monitor_name text;
begin
  if actor is null or not exists (
    select 1 from public.corrector_profiles cp
    join public.profiles p on p.id = cp.profile_id
    where cp.profile_id = actor and cp.is_enabled = true
      and p.role in ('corrector'::public.app_role,'mentor'::public.app_role)
  ) then raise exception 'Acesso restrito a corretores habilitados.'; end if;

  if nullif(btrim(message_text),'') is null or char_length(message_text) > 1000 then
    raise exception 'A mensagem deve conter entre 1 e 1000 caracteres.';
  end if;

  select * into slot_row
  from public.monitoring_availability_slots
  where id = target_slot_id and created_by = actor
  for update;
  if not found or slot_row.status <> 'booked' or slot_row.booked_by is null then
    raise exception 'Não há uma reserva ativa para enviar mensagem.';
  end if;

  select coalesce(nullif(btrim(full_name),''),'Seu monitor')
    into monitor_name
  from public.profiles where id = actor;
  recipient := slot_row.booked_by;

  insert into public.user_notifications(
    user_id, notification_type, title, body, href, in_app_visible
  ) values (
    recipient, 'monitoring_message',
    'Mensagem do monitor de redação',
    monitor_name || ': ' || btrim(message_text),
    '/student/monitoria',
    true
  ) returning id into notification_id;

  return notification_id;
end;
$$;

revoke all on function public.send_monitoring_student_message(uuid,text) from public, anon;
grant execute on function public.send_monitoring_student_message(uuid,text) to authenticated;

commit;
