begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'simulado-acompanhamento',
  'simulado-acompanhamento',
  false,
  15728640,
  array['application/pdf','image/jpeg','image/png','image/webp']
)
on conflict (id) do update set
  public = false,
  file_size_limit = 15728640,
  allowed_mime_types = array['application/pdf','image/jpeg','image/png','image/webp'];

drop policy if exists accompaniment_files_insert_own on storage.objects;
create policy accompaniment_files_insert_own on storage.objects
for insert to authenticated with check (
  bucket_id = 'simulado-acompanhamento'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

drop policy if exists accompaniment_files_read_participants on storage.objects;
create policy accompaniment_files_read_participants on storage.objects
for select to authenticated using (
  bucket_id = 'simulado-acompanhamento'
  and (
    (storage.foldername(name))[1] = (select auth.uid())::text
    or public.is_admin()
    or exists (
      select 1 from public.accompaniment_bookings b
      where b.student_id = (select auth.uid())
        and (b.simulado_path = name or b.corrected_file_path = name)
    )
    or exists (
      select 1 from public.accompaniment_bookings b
      where b.monitor_id = (select auth.uid())
        and (b.simulado_path = name or b.corrected_file_path = name)
    )
  )
);

-- A reserva aceita o arquivo do simulado e observações do aluno na mesma transação.
drop function if exists public.book_accompaniment_slot(uuid);
create function public.book_accompaniment_slot(
  target_slot_id uuid,
  target_simulado_path text default null,
  target_student_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  slot_row public.accompaniment_availability_slots%rowtype;
  wallet_balance bigint;
  booking_id uuid;
  debit_id uuid;
begin
  if actor is null or not exists (
    select 1 from public.profiles where id = actor and role = 'student'::public.app_role
  ) then raise exception 'Apenas alunos podem agendar acompanhamento.'; end if;

  if target_simulado_path is not null and (
    split_part(target_simulado_path, '/', 1) <> actor::text
    or length(target_simulado_path) > 500
    or not exists (
      select 1 from storage.objects o
      where o.bucket_id = 'simulado-acompanhamento' and o.name = target_simulado_path
    )
  ) then raise exception 'Arquivo de simulado inválido.'; end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text, 8703));
  select * into slot_row from public.accompaniment_availability_slots
  where id = target_slot_id for update;
  if not found or slot_row.status <> 'available' then raise exception 'Esse horário não está mais disponível.'; end if;
  if slot_row.starts_at <= now() then raise exception 'Não é possível reservar um horário passado.'; end if;

  select coalesce(sum(amount_delta),0) into wallet_balance
  from public.accompaniment_wallet_transactions where student_id = actor;
  if wallet_balance < 1 then raise exception 'Você não possui créditos de acompanhamento disponíveis.'; end if;

  update public.accompaniment_availability_slots
  set status = 'booked', booked_by = actor
  where id = target_slot_id and status = 'available';
  if not found then raise exception 'Esse horário acabou de ser reservado.'; end if;

  insert into public.accompaniment_wallet_transactions(
    student_id, amount_delta, transaction_type, description, idempotency_key, created_by
  ) values (
    actor, -1, 'debit',
    'Crédito de acompanhamento utilizado em ' ||
      to_char(slot_row.starts_at at time zone 'America/Recife', 'DD/MM/YYYY HH24:MI'),
    'accompaniment-slot-debit:' || target_slot_id::text, actor
  ) returning id into debit_id;

  insert into public.accompaniment_bookings(
    slot_id, student_id, monitor_id, wallet_transaction_id, simulado_path, student_notes
  ) values (
    target_slot_id, actor, slot_row.monitor_id, debit_id, target_simulado_path,
    nullif(left(coalesce(target_student_notes,''),3000),'')
  ) returning id into booking_id;
  return booking_id;
end;
$$;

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
  ) then raise exception 'Apenas monitores habilitados podem enviar devolutivas.'; end if;

  if target_corrected_file_path is not null and (
    split_part(target_corrected_file_path, '/', 1) <> actor::text
    or length(target_corrected_file_path) > 500
    or not exists (
      select 1 from storage.objects o
      where o.bucket_id = 'simulado-acompanhamento' and o.name = target_corrected_file_path
    )
  ) then raise exception 'Arquivo corrigido inválido.'; end if;

  update public.accompaniment_bookings
  set monitor_feedback = nullif(left(coalesce(target_feedback,''),5000),''),
      corrected_file_path = coalesce(target_corrected_file_path, corrected_file_path),
      status = case when mark_completed then 'completed' else status end,
      updated_at = now()
  where id = target_booking_id and monitor_id = actor and status <> 'cancelled';
  if not found then raise exception 'Atendimento não encontrado ou não pertence a este monitor.'; end if;
end;
$$;

create or replace function public.admin_adjust_accompaniment_credits(
  target_student_id uuid,
  credits_delta integer,
  adjustment_reason text,
  request_key text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare created_id uuid;
begin
  if not public.is_admin() then raise exception 'Apenas administradores podem ajustar créditos.'; end if;
  if credits_delta = 0 or abs(credits_delta) > 500 then raise exception 'Quantidade inválida.'; end if;
  if not exists (select 1 from public.profiles where id = target_student_id and role = 'student'::public.app_role) then
    raise exception 'Aluno não encontrado.';
  end if;
  insert into public.accompaniment_wallet_transactions(
    student_id, amount_delta, transaction_type, description, idempotency_key, created_by
  ) values (
    target_student_id, credits_delta, 'adjustment',
    left('Ajuste administrativo: ' || coalesce(nullif(btrim(adjustment_reason),''),'sem motivo'), 300),
    'admin-accompaniment:' || request_key, (select auth.uid())
  ) on conflict (idempotency_key) do update set idempotency_key = excluded.idempotency_key
  returning id into created_id;
  return created_id;
end;
$$;

revoke all on function public.book_accompaniment_slot(uuid,text,text) from public, anon;
grant execute on function public.book_accompaniment_slot(uuid,text,text) to authenticated;
revoke all on function public.monitor_save_accompaniment_feedback(uuid,text,text,boolean) from public, anon;
grant execute on function public.monitor_save_accompaniment_feedback(uuid,text,text,boolean) to authenticated;
revoke all on function public.admin_adjust_accompaniment_credits(uuid,integer,text,text) from public, anon;
grant execute on function public.admin_adjust_accompaniment_credits(uuid,integer,text,text) to authenticated;

commit;
