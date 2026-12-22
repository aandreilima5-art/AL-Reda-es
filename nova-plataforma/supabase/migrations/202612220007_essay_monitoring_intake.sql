begin;

-- Booking information is separate from public availability slots. Historical
-- bookings without an intake stay valid; every new reservation requires it.
create table if not exists public.essay_monitoring_intakes (
 booking_id uuid primary key references public.monitoring_availability_slots(id) on delete cascade,
 kind text not null check(kind in ('conversation','correction')),
 topic text not null check(length(btrim(topic)) between 1 and 300),
 goal text not null default '' check(length(goal)<=2000),
 preferred_rubric_id uuid,
 preferred_rubric_title text,
 check ((preferred_rubric_id is null and preferred_rubric_title is null)
  or (preferred_rubric_id is not null and preferred_rubric_title is not null and kind='correction'))
);
alter table public.essay_monitoring_intakes enable row level security;
revoke all on public.essay_monitoring_intakes from public,anon,authenticated;

-- Authorized readers only; the availability list never exposes intake data.
create or replace function public.list_essay_monitoring_intakes(target_slots uuid[])
returns table(booking_id uuid,kind text,topic text,goal text,preferred_rubric_id uuid,preferred_rubric_title text,has_pdf boolean)
language sql stable security definer set search_path='' as $$
 select s.id,i.kind,i.topic,i.goal,i.preferred_rubric_id,i.preferred_rubric_title,s.essay_pdf_path is not null
 from public.monitoring_availability_slots s left join public.essay_monitoring_intakes i on s.id=i.booking_id
 where auth.uid() is not null and s.id=any(target_slots) and s.booked_by is not null and s.status in ('booked','cancelled')
  and (s.booked_by=auth.uid() or public.is_admin()
   or (s.created_by=auth.uid() and s.status='booked' and exists(
    select 1 from public.corrector_profiles c where c.profile_id=auth.uid() and c.is_enabled))
   or 'mentorship'=any(public.pedagogical_scopes(s.booked_by)));
$$;
revoke all on function public.list_essay_monitoring_intakes(uuid[]) from public,anon;
grant execute on function public.list_essay_monitoring_intakes(uuid[]) to authenticated;

-- Only files in the student's own private storage prefix may be attached.
create or replace function public.valid_monitoring_pdf_for_student(target_path text,target_student uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select target_path is not null and target_student is not null
  and split_part(target_path,'/',1)=target_student::text and length(target_path)<=500
  and exists(select 1 from storage.objects o where o.bucket_id='monitoring-essays' and o.name=target_path
     and o.metadata->>'mimetype'='application/pdf');
$$;
revoke all on function public.valid_monitoring_pdf_for_student(text,uuid) from public,anon,authenticated;

create or replace function public.book_monitoring_slot_with_intake(target_slot_id uuid,target_pdf_path text,target_topic text,target_kind text,target_goal text,target_rubric uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); s public.monitoring_availability_slots%rowtype; token uuid:=gen_random_uuid(); result uuid; model_title text;
begin
 if actor is null or not exists(select 1 from public.profiles where id=actor and role='student') then raise exception 'Ação exclusiva para alunos.'; end if;
 if target_pdf_path is not null and not public.valid_monitoring_pdf_for_student(target_pdf_path,actor) then raise exception 'Anexe um PDF válido de até 4 MB.'; end if;
 if target_kind is null or target_kind not in ('conversation','correction') then raise exception 'Selecione o tipo de atendimento.'; end if;
 if length(btrim(coalesce(target_topic,''))) not between 1 and 300 or length(coalesce(target_goal,''))>2000 then
  raise exception 'Informe o tema e revise as informações da monitoria.'; end if;
 if target_rubric is not null then
  if target_kind<>'correction' then raise exception 'Escolha o modelo apenas para correção.'; end if;
  select r.title into model_title from public.essay_rubrics r where r.id=target_rubric and r.is_active
   and exists(select 1 from public.rubric_criteria c where c.rubric_id=r.id);
  if not found then raise exception 'Modelo de correção indisponível. Escolha outro modelo ou não informe.'; end if;
 end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text,3));
 select * into s from public.monitoring_availability_slots where id=target_slot_id for update;
 if not found or s.status<>'available' or s.starts_at<=now() or not exists(select 1 from public.corrector_profiles c where c.profile_id=s.created_by and c.is_enabled) then raise exception 'Horário indisponível.'; end if;
 if (select coalesce(sum(amount_delta),0) from public.monitoring_wallet_transactions where student_id=actor)<1 or (select coalesce(sum(amount_delta),0) from public.monitoring_credit_transactions where student_id=actor)<1 then raise exception 'Crédito ou limite de monitoria insuficiente.'; end if;
 update public.monitoring_availability_slots set status='booked',booked_by=actor,essay_pdf_path=target_pdf_path,booking_token=token,corrector_confirmed_at=null where id=s.id;
 insert into public.essay_monitoring_intakes(booking_id,kind,topic,goal,preferred_rubric_id,preferred_rubric_title)
 values(s.id,target_kind,btrim(target_topic),btrim(coalesce(target_goal,'')),target_rubric,model_title);
 insert into public.monitoring_wallet_transactions(student_id,amount_delta,transaction_type,description,idempotency_key,created_by) values(actor,-1,'debit','Reserva de monitoria de redação','monitoring-wallet-debit:'||token,actor) returning id into result;
 insert into public.monitoring_credit_transactions(student_id,amount_delta,transaction_type,description,idempotency_key,created_by) values(actor,-1,'booking','Uso do limite de monitoria','monitoring-booking-limit:'||token,actor);
 return result;
end; $$;
revoke all on function public.book_monitoring_slot_with_intake(uuid,text,text,text,text,uuid) from public,anon;
grant execute on function public.book_monitoring_slot_with_intake(uuid,text,text,text,text,uuid) to authenticated;

-- Old UI must not bypass the mandatory title and type. It stays compatible
-- for reads, but a stale booking form receives a clear refresh instruction.
create or replace function public.book_monitoring_slot_with_pdf(target_slot_id uuid,target_pdf_path text)
returns uuid language plpgsql security definer set search_path='' as $$
begin raise exception 'Atualize a página para preencher o tema e tipo de monitoria.'; end; $$;
revoke all on function public.book_monitoring_slot_with_pdf(uuid,text) from public,anon;
grant execute on function public.book_monitoring_slot_with_pdf(uuid,text) to authenticated;

-- Uploading/replacing a PDF is independent of the reservation's credit debit.
-- Lock the same booking and student as rescheduling to prevent races.
create or replace function public.student_update_monitoring_pdf(target_slot_id uuid,target_pdf_path text)
returns text language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); s public.monitoring_availability_slots%rowtype;
begin
 if actor is null or not exists(select 1 from public.profiles where id=actor and role='student')
 then raise exception 'Ação exclusiva para alunos.'; end if;
 if not public.valid_monitoring_pdf_for_student(target_pdf_path,actor) then raise exception 'Anexe um PDF válido.'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text,3));
 select * into s from public.monitoring_availability_slots where id=target_slot_id and booked_by=actor for update;
 if not found or s.status<>'booked' or s.starts_at<=clock_timestamp() then raise exception 'O prazo para alterar o PDF terminou.'; end if;
 update public.monitoring_availability_slots set essay_pdf_path=target_pdf_path where id=s.id;
 return s.essay_pdf_path;
end; $$;
revoke all on function public.student_update_monitoring_pdf(uuid,text) from public,anon;
grant execute on function public.student_update_monitoring_pdf(uuid,text) to authenticated;

create or replace function public.student_change_monitoring_booking(target_slot_id uuid,new_slot_id uuid default null)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); s public.monitoring_availability_slots%rowtype; dest public.monitoring_availability_slots%rowtype; token uuid;
begin
 if actor is null then raise exception 'Faça login.'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text,3));
 select * into s from public.monitoring_availability_slots where id=target_slot_id and booked_by=actor for update;
 if not found or s.status<>'booked' or s.starts_at<=now() then raise exception 'A reserva não pode mais ser alterada.'; end if;
 token:=coalesce(s.booking_token,s.id);
 if new_slot_id is not null then
  select * into dest from public.monitoring_availability_slots where id=new_slot_id for update;
  if not found or dest.status<>'available' or dest.starts_at<=now() or not exists(select 1 from public.corrector_profiles c where c.profile_id=dest.created_by and c.is_enabled) then raise exception 'Novo horário indisponível.'; end if;
  update public.monitoring_availability_slots set status='booked',booked_by=actor,essay_pdf_path=s.essay_pdf_path,booking_token=token,corrector_confirmed_at=null where id=dest.id;
  insert into public.essay_monitoring_intakes(booking_id,kind,topic,goal,preferred_rubric_id,preferred_rubric_title)
  select dest.id,i.kind,i.topic,i.goal,i.preferred_rubric_id,i.preferred_rubric_title from public.essay_monitoring_intakes i where i.booking_id=s.id;
  insert into public.user_notifications(user_id,notification_type,title,body,href,in_app_visible) values(dest.created_by,'monitoring_rescheduled','Monitoria reagendada','Um aluno reservou um novo horário em sua agenda.','/corrector/monitoria',true);
 else
  insert into public.monitoring_wallet_transactions(student_id,amount_delta,transaction_type,description,idempotency_key,created_by) values(actor,1,'refund','Crédito devolvido por cancelamento de monitoria','monitoring-wallet-refund:'||token,actor) on conflict(idempotency_key) do nothing;
  insert into public.monitoring_credit_transactions(student_id,amount_delta,transaction_type,description,idempotency_key,created_by) values(actor,1,'refund','Limite devolvido por cancelamento de monitoria','monitoring-booking-refund:'||token,actor) on conflict(idempotency_key) do nothing;
 end if;
 update public.monitoring_availability_slots set status='cancelled',cancelled_at=now(),cancellation_reason=case when new_slot_id is null then 'Cancelada pelo aluno' else 'Reagendada pelo aluno' end where id=s.id;
 insert into public.monitoring_availability_slots(starts_at,ends_at,created_by) values(s.starts_at,s.ends_at,s.created_by);
 if s.created_by is not null then insert into public.user_notifications(user_id,notification_type,title,body,href,in_app_visible) values(s.created_by,'monitoring_cancelled','Horário liberado','O aluno cancelou ou reagendou a monitoria. O horário anterior foi liberado.','/corrector/monitoria',true); end if;
end; $$;
revoke all on function public.student_change_monitoring_booking(uuid,uuid) from public,anon;
grant execute on function public.student_change_monitoring_booking(uuid,uuid) to authenticated;

create or replace function public.get_essay_monitoring_report(target_booking uuid,target_student uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  if not ('essay'=any(public.pedagogical_scopes(target_student))) then return null; end if;
  select jsonb_build_object('id',s.id,'starts_at',s.starts_at,'ends_at',s.ends_at,
    'can_record',s.starts_at<=now(),'report_id',n.id,'observations',n.observations,
    'improvements',n.improvements,'next_steps',n.next_steps,'score',n.score,'score_max',n.score_max,
    'updated_at',n.updated_at,'intake',case when i.booking_id is not null then to_jsonb(i) else null end,'student_feedback',case when f.booking_id is not null then to_jsonb(f) else null end)
  into result from public.monitoring_availability_slots s
  left join public.pedagogical_notes n on n.booking_id=s.id and n.monitoring_report
  left join public.essay_monitoring_feedback f on f.booking_id=s.id
  left join public.essay_monitoring_intakes i on i.booking_id=s.id
  where s.id=target_booking and s.created_by=auth.uid() and s.booked_by=target_student and s.status='booked';
  return result;
end; $$;
revoke all on function public.get_essay_monitoring_report(uuid,uuid) from public,anon;
grant execute on function public.get_essay_monitoring_report(uuid,uuid) to authenticated;

commit;
