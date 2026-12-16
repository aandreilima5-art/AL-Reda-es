-- Enforce monitor enablement inside the database RPC as well as the UI.
begin;

create or replace function public.monitor_save_accompaniment_feedback(
  target_booking_id uuid,
  target_feedback text,
  target_corrected_file_path text default null,
  mark_completed boolean default false
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare actor uuid := (select auth.uid());
begin
  if actor is null or not exists (
    select 1 from public.accompaniment_monitor_profiles
    where profile_id = actor and is_enabled = true
  ) then
    raise exception 'Apenas monitores de acompanhamento habilitados podem enviar devolutivas.';
  end if;

  if target_corrected_file_path is not null and (
    split_part(target_corrected_file_path, '/', 1) <> actor::text
    or length(target_corrected_file_path) > 500
    or not exists (
      select 1 from storage.objects o
      where o.bucket_id = 'simulado-acompanhamento'
        and o.name = target_corrected_file_path
    )
  ) then
    raise exception 'Arquivo corrigido inválido.';
  end if;

  update public.accompaniment_bookings
  set monitor_feedback = nullif(left(coalesce(target_feedback, ''), 5000), ''),
      corrected_file_path = coalesce(target_corrected_file_path, corrected_file_path),
      status = case when mark_completed then 'completed' else status end,
      updated_at = now()
  where id = target_booking_id
    and monitor_id = actor
    and status <> 'cancelled';

  if not found then
    raise exception 'Atendimento não encontrado ou não pertence a este monitor.';
  end if;
end;
$$;

revoke all on function public.monitor_save_accompaniment_feedback(uuid,text,text,boolean) from public, anon;
grant execute on function public.monitor_save_accompaniment_feedback(uuid,text,text,boolean) to authenticated;

commit;
