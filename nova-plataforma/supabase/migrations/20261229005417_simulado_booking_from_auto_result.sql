create or replace function public.book_accompaniment_result(target_slot_id uuid,target_submission uuid,target_student_notes text default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); slot_row public.accompaniment_availability_slots%rowtype; report public.simulado_auto_submissions%rowtype; wallet_balance bigint; booking_id uuid; debit_id uuid;
begin
 if actor is null or not exists(select 1 from public.profiles where id=actor and role='student'::public.app_role) then raise exception 'Apenas alunos podem agendar acompanhamento.'; end if;
 select * into report from public.simulado_auto_submissions where id=target_submission and student_id=actor;
 if not found then raise exception 'Conferência inválida.'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text,8703));
 select * into slot_row from public.accompaniment_availability_slots where id=target_slot_id for update;
 if not found or slot_row.status<>'available' or slot_row.starts_at<=now() then raise exception 'Horário indisponível.'; end if;
 if not exists(select 1 from public.accompaniment_monitor_profiles m where m.profile_id=slot_row.monitor_id and m.is_enabled) then raise exception 'Monitor indisponível.'; end if;
 select coalesce(sum(amount_delta),0) into wallet_balance from public.accompaniment_wallet_transactions where student_id=actor;
 if wallet_balance<1 then raise exception 'Você não possui créditos de acompanhamento disponíveis.'; end if;
 update public.accompaniment_availability_slots set status='booked',booked_by=actor where id=target_slot_id and status='available';
 if not found then raise exception 'Esse horário acabou de ser reservado.'; end if;
 insert into public.accompaniment_wallet_transactions(student_id,amount_delta,transaction_type,description,idempotency_key,created_by)
 values(actor,-1,'debit','Crédito de chamada de simulado utilizado em '||to_char(slot_row.starts_at at time zone 'America/Recife','DD/MM/YYYY HH24:MI'),'accompaniment-slot-debit:'||gen_random_uuid()::text,actor) returning id into debit_id;
 insert into public.accompaniment_bookings(slot_id,student_id,monitor_id,wallet_transaction_id,student_notes)
 values(target_slot_id,actor,slot_row.monitor_id,debit_id,nullif(left(coalesce(target_student_notes,''),3000),'')) returning id into booking_id;
 insert into public.simulado_diagnostics(booking_id,exam_id,student_id,monitor_id,exam_title,question_count,correct_count,wrong_count,blank_count,annulled_count,groups,answers,notes)
 values(booking_id,report.exam_id,actor,slot_row.monitor_id,report.exam_title,report.question_count,report.correct_count,report.wrong_count,report.blank_count,report.annulled_count,report.groups,report.answers,'Conferência automática vinculada ao agendamento.');
 return booking_id;
end; $$;
revoke all on function public.book_accompaniment_result(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.book_accompaniment_result(uuid,uuid,text) to authenticated;
