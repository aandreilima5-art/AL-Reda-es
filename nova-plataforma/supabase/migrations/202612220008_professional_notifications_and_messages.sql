begin;

insert into public.notification_preferences(notification_type,label,description) values
 ('professional_appointment','Agendamentos e alterações','Reservas, confirmações, cancelamentos e reagendamentos dos atendimentos.'),
 ('professional_essay','Fila e atribuição de redações','Novas redações na fila geral e correções atribuídas.'),
 ('professional_question','Dúvidas para monitores','Novas perguntas das disciplinas e sessões atribuídas.'),
 ('professional_message','Mensagens entre alunos e profissionais','Nova mensagem recebida, com acesso à conversa pela plataforma.'),
 ('professional_reminder','Lembretes da agenda profissional','Atendimentos de hoje e amanhã.')
on conflict(notification_type) do nothing;

create table if not exists public.professional_conversations(
 id uuid primary key default gen_random_uuid(),
 student_id uuid not null references public.profiles(id) on delete cascade,
 professional_id uuid not null references public.profiles(id) on delete cascade,
 service text not null check(service in ('essay_monitoring','essay_correction','mentorship','simulado','lesson','interactive')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(student_id,professional_id,service),
 check(student_id<>professional_id)
);
create index if not exists professional_conversations_student_idx on public.professional_conversations(student_id,updated_at desc);
create index if not exists professional_conversations_professional_idx on public.professional_conversations(professional_id,updated_at desc);
create table if not exists public.professional_conversation_messages(
 id uuid primary key default gen_random_uuid(),
 conversation_id uuid not null references public.professional_conversations(id) on delete cascade,
 sender_id uuid not null references public.profiles(id) on delete cascade,
 body text not null check(length(btrim(body)) between 1 and 2000),
 created_at timestamptz not null default now()
);
create index if not exists professional_messages_conversation_idx on public.professional_conversation_messages(conversation_id,created_at desc,id desc);
alter table public.professional_conversations enable row level security;
alter table public.professional_conversation_messages enable row level security;
revoke all on public.professional_conversations,public.professional_conversation_messages from public,anon,authenticated;
grant select on public.professional_conversations,public.professional_conversation_messages to authenticated;

create or replace function public.professional_conversation_enabled(target_professional uuid,target_service text)
returns boolean language sql stable security definer set search_path='' as $$
 select case target_service
 when 'essay_monitoring' then exists(select 1 from public.corrector_profiles p where p.profile_id=target_professional and p.is_enabled)
 when 'essay_correction' then exists(select 1 from public.corrector_profiles p where p.profile_id=target_professional and p.is_enabled)
 when 'mentorship' then exists(select 1 from public.mentor_profiles p where p.profile_id=target_professional and p.is_enabled)
 when 'simulado' then exists(select 1 from public.accompaniment_monitor_profiles p where p.profile_id=target_professional and p.is_enabled)
 when 'lesson' then exists(select 1 from public.private_teacher_profiles p where p.profile_id=target_professional and p.is_enabled)
 when 'interactive' then exists(select 1 from public.interactive_monitor_profiles p where p.profile_id=target_professional and p.is_enabled)
 else false end;
$$;
revoke all on function public.professional_conversation_enabled(uuid,text) from public,anon,authenticated;

create or replace function public.can_read_professional_conversation(target_conversation uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists(select 1 from public.professional_conversations c where c.id=target_conversation
  and (c.student_id=auth.uid() or (c.professional_id=auth.uid() and public.professional_conversation_enabled(c.professional_id,c.service))));
$$;
revoke all on function public.can_read_professional_conversation(uuid) from public,anon;
grant execute on function public.can_read_professional_conversation(uuid) to authenticated;
drop policy if exists professional_conversation_reader on public.professional_conversations;
create policy professional_conversation_reader on public.professional_conversations for select to authenticated
 using (public.can_read_professional_conversation(id));
drop policy if exists professional_conversation_message_reader on public.professional_conversation_messages;
create policy professional_conversation_message_reader on public.professional_conversation_messages for select to authenticated
 using (public.can_read_professional_conversation(conversation_id));

-- Never callable by authenticated users: only trusted booking/assignment
-- events can establish an authorized student-professional relationship.
create or replace function public.ensure_professional_conversation(target_student uuid,target_professional uuid,target_service text)
returns uuid language plpgsql security definer set search_path='' as $$
declare result uuid;
begin
 if target_student is null or target_professional is null or target_student=target_professional then return null; end if;
 if not public.professional_conversation_enabled(target_professional,target_service) then return null; end if;
 insert into public.professional_conversations(student_id,professional_id,service)
 values(target_student,target_professional,target_service)
 on conflict(student_id,professional_id,service) do nothing returning id into result;
 if result is null then select id into result from public.professional_conversations
  where student_id=target_student and professional_id=target_professional and service=target_service; end if;
 return result;
end; $$;
revoke all on function public.ensure_professional_conversation(uuid,uuid,text) from public,anon,authenticated;

create or replace function public.list_professional_conversations()
returns table(id uuid, service text, counterpart_name text, updated_at timestamptz, last_message text, can_send boolean)
language sql stable security definer set search_path='' as $$
 select c.id,c.service,coalesce(nullif(btrim(p.full_name),''),'Participante'),c.updated_at,
  (select m.body from public.professional_conversation_messages m where m.conversation_id=c.id order by m.created_at desc,m.id desc limit 1),
  public.professional_conversation_enabled(c.professional_id,c.service)
 from public.professional_conversations c join public.profiles p on p.id=case when c.student_id=auth.uid() then c.professional_id else c.student_id end
 where public.can_read_professional_conversation(c.id)
 order by c.updated_at desc,c.id limit 200;
$$;
revoke all on function public.list_professional_conversations() from public,anon;
grant execute on function public.list_professional_conversations() to authenticated;

create or replace function public.send_professional_message(target_conversation uuid,message_text text)
returns uuid language plpgsql security definer set search_path='' as $$
declare c public.professional_conversations%rowtype; result uuid; recipient uuid;
begin
 if not public.can_read_professional_conversation(target_conversation) then raise exception 'Conversa indisponível.'; end if;
 select * into c from public.professional_conversations where id=target_conversation for update;
 if not public.professional_conversation_enabled(c.professional_id,c.service) then raise exception 'Profissional indisponível.'; end if;
 if length(btrim(coalesce(message_text,''))) not between 1 and 2000 then raise exception 'Informe uma mensagem de até 2.000 caracteres.'; end if;
 recipient:=case when auth.uid()=c.student_id then c.professional_id else c.student_id end;
 insert into public.professional_conversation_messages(conversation_id,sender_id,body)
 values(c.id,auth.uid(),btrim(message_text)) returning id into result;
 update public.professional_conversations set updated_at=now() where id=c.id;
 perform public.enqueue_notification(recipient,'professional:message:'||result,'professional_message','Você recebeu uma nova mensagem',
  'Uma nova mensagem está disponível na sua caixa de mensagens da Redações S.A. Abra a conversa para ler e responder com segurança.',
  '/mensagens?thread='||c.id);
 return result;
end; $$;
revoke all on function public.send_professional_message(uuid,text) from public,anon;
grant execute on function public.send_professional_message(uuid,text) to authenticated;

-- Convert the monitoria's one-way communication form into the same inbox.
create or replace function public.send_monitoring_student_message(target_slot_id uuid,message_text text)
returns uuid language plpgsql security definer set search_path='' as $$
declare s public.monitoring_availability_slots%rowtype; conversation uuid;
begin
 select * into s from public.monitoring_availability_slots where id=target_slot_id and created_by=auth.uid() and status='booked';
 if not found or s.booked_by is null then raise exception 'Não há uma reserva ativa para enviar mensagem.'; end if;
 conversation:=public.ensure_professional_conversation(s.booked_by,s.created_by,'essay_monitoring');
 if conversation is null then raise exception 'Acesso restrito a profissionais habilitados.'; end if;
 return public.send_professional_message(conversation,message_text);
end; $$;
revoke all on function public.send_monitoring_student_message(uuid,text) from public,anon;
grant execute on function public.send_monitoring_student_message(uuid,text) to authenticated;

create or replace function public.notify_professional_appointment(
 target_student uuid,target_professional uuid,target_service text,event_label text,event_date timestamptz,
 professional_href text,student_href text,notify_professional boolean default true,notify_student boolean default true)
returns void language plpgsql security definer set search_path='' as $$
declare event_key text:='professional:appointment:'||gen_random_uuid(); date_text text;
begin
 if target_student is null or target_professional is null or target_student=target_professional then return; end if;
 perform public.ensure_professional_conversation(target_student,target_professional,target_service);
 date_text:=case when event_date is null then '' else ' Horário: '||to_char(event_date at time zone 'America/Recife','DD/MM/YYYY às HH24:MI')||'.' end;
 if notify_professional and public.professional_conversation_enabled(target_professional,target_service) then
  perform public.enqueue_notification(target_professional,event_key,'professional_appointment',event_label,
   'Houve uma atualização em um atendimento da sua agenda.'||date_text||' Confira os detalhes na plataforma.',professional_href);
 end if;
 if notify_student then
  perform public.enqueue_notification(target_student,event_key,'professional_appointment',event_label,
   'Houve uma atualização em seu atendimento.'||date_text||' Confira os detalhes na plataforma.',student_href);
 end if;
end; $$;
revoke all on function public.notify_professional_appointment(uuid,uuid,text,text,timestamptz,text,text,boolean,boolean) from public,anon,authenticated;

-- Every status/date transition is handled once in the same DB transaction.
-- No historical backfill of email events.
create or replace function public.enqueue_professional_work_event()
returns trigger language plpgsql security definer set search_path='' as $$
declare before_row jsonb:='{}'::jsonb; after_row jsonb:=to_jsonb(new); old_status text; new_status text;
 student uuid; professional uuid; event_date timestamptz; label text; prior_professional uuid; r record;
begin
 if tg_op='UPDATE' then before_row:=to_jsonb(old); end if;
 old_status:=before_row->>'status';new_status:=after_row->>'status';
 if tg_table_name='monitoring_availability_slots' then
  student:=new.booked_by;professional:=new.created_by;event_date:=new.starts_at;
  if new_status='booked' and old_status is distinct from 'booked' then
   if new.booking_token is not null and exists(select 1 from public.monitoring_availability_slots s
    where s.id<>new.id and s.booked_by=student and coalesce(s.booking_token,s.id)=new.booking_token) then label:='Monitoria de redação reagendada';
   else label:='Nova monitoria de redação agendada'; end if;
  elsif new_status='cancelled' and old_status='booked' then
   if new.cancellation_reason='Reagendada pelo aluno' then
    select s.created_by into prior_professional from public.monitoring_availability_slots s
      where s.id<>new.id and s.status='booked' and coalesce(s.booking_token,s.id)=coalesce(new.booking_token,new.id) limit 1;
    if prior_professional=professional then return new; end if;
    perform public.notify_professional_appointment(student,professional,'essay_monitoring','Horário anterior de monitoria liberado',event_date,'/corrector/monitoria','/student/monitoria',true,false);
    return new;
   else label:='Monitoria de redação cancelada'; end if;
  elsif new_status='booked' and old_status='booked' and new.essay_pdf_path is not null and before_row->>'essay_pdf_path' is distinct from after_row->>'essay_pdf_path' then
   if public.professional_conversation_enabled(professional,'essay_monitoring') then
    perform public.enqueue_notification(professional,'professional:monitoring-pdf:'||gen_random_uuid(),'professional_essay','PDF de monitoria disponível','O aluno anexou ou atualizou o arquivo da redação de uma monitoria. Confira o documento em sua agenda.','/corrector/monitoria');
   end if;
   return new;
  elsif new_status='booked' and new.corrector_confirmed_at is not null and before_row->>'corrector_confirmed_at' is null then
   perform public.notify_professional_appointment(student,professional,'essay_monitoring','Monitoria de redação confirmada',event_date,'/corrector/monitoria','/student/monitoria',false,true);return new;
  end if;
  if label is not null then perform public.notify_professional_appointment(student,professional,'essay_monitoring',label,event_date,'/corrector/monitoria','/student/monitoria'); end if;
 elsif tg_table_name='accompaniment_bookings' then
  student:=new.student_id;professional:=new.monitor_id;
  select s.starts_at into event_date from public.accompaniment_availability_slots s where s.id=new.slot_id;
  if new_status='scheduled' and tg_op='INSERT' then label:='Novo atendimento de simulado agendado';
  elsif old_status='scheduled' and new_status='cancelled' then label:='Atendimento de simulado cancelado';
  elsif new_status='scheduled' and before_row->>'slot_id' is distinct from after_row->>'slot_id' then label:='Atendimento de simulado reagendado';end if;
  if label is not null then perform public.notify_professional_appointment(student,professional,'simulado',label,event_date,'/acompanhamento-monitor','/student/acompanhamento'); end if;
 elsif tg_table_name='mentorship_session_requests' then
  student:=new.student_id;professional:=new.mentor_id;event_date:=new.requested_at;
  if new_status='pending' and tg_op='INSERT' then label:='Nova solicitação de mentoria';
  elsif new_status='pending' and old_status='pending' and before_row->>'requested_at' is distinct from after_row->>'requested_at' then label:='Solicitação de mentoria reagendada';
  elsif new_status='cancelled' and old_status='pending' then label:='Solicitação de mentoria cancelada';
  elsif new_status='rejected' and old_status='pending' then label:='Solicitação de mentoria não aprovada'; end if;
  if label is not null then perform public.notify_professional_appointment(student,professional,'mentorship',label,event_date,'/mentor/agenda','/student/mentoria');end if;
 elsif tg_table_name='mentorship_sessions' then
  select e.student_id,e.mentor_id into student,professional from public.mentorship_enrollments e where e.id=new.enrollment_id;
  event_date:=new.scheduled_at;
  if new_status='scheduled' and old_status is distinct from 'scheduled' then label:='Mentoria agendada';
  elsif new_status='cancelled' and old_status='scheduled' then label:='Mentoria cancelada';
  elsif new_status='scheduled' and before_row->>'scheduled_at' is distinct from after_row->>'scheduled_at' then label:='Mentoria reagendada';end if;
  if label is not null then perform public.notify_professional_appointment(student,professional,'mentorship',label,event_date,'/mentor/agenda','/student/mentoria');end if;
 elsif tg_table_name='mentorship_enrollments' then
  if new_status='active' and new.mentor_id is not null and (old_status is distinct from 'active' or before_row->>'mentor_id' is distinct from after_row->>'mentor_id') then
   perform public.ensure_professional_conversation(new.student_id,new.mentor_id,'mentorship');
   if public.professional_conversation_enabled(new.mentor_id,'mentorship') then
    perform public.enqueue_notification(new.mentor_id,'professional:mentor-enrollment:'||gen_random_uuid(),'professional_appointment','Novo aluno na sua mentoria','Um aluno foi vinculado ao seu acompanhamento. Confira seus mentorados.','/mentor');
   end if;
  end if;
 elsif tg_table_name='private_lesson_requests' then
  if new_status='pending' and tg_op='INSERT' then label:='Nova solicitação de aula particular';
  elsif new_status='cancelled' and old_status is distinct from 'cancelled' then label:='Aula particular cancelada';
  elsif new_status in ('pending','accepted','scheduled') and before_row->>'requested_at' is distinct from after_row->>'requested_at' then label:='Aula particular reagendada';
  elsif new_status='accepted' and old_status is distinct from 'accepted' then label:='Aula particular aceita';
  elsif new_status='declined' and old_status is distinct from 'declined' then label:='Aula particular não aceita';
  elsif new_status='scheduled' and old_status is distinct from 'scheduled' then label:='Aula particular agendada';end if;
  if label is not null then perform public.notify_professional_appointment(new.student_id,new.teacher_id,'lesson',label,new.requested_at,'/professor','/student/aulas');end if;
 elsif tg_table_name='essays' then
  if new_status='submitted' and old_status is distinct from 'submitted' then
   for r in select c.profile_id from public.corrector_profiles c where c.is_enabled and c.profile_id<>new.student_id loop
    perform public.enqueue_notification(r.profile_id,'professional:essay-queue:'||new.id||':'||gen_random_uuid(),'professional_essay','Nova redação na fila de correção','Uma redação entrou na fila geral. Acesse sua área de corretor para assumir uma correção.','/corrector#fila-geral');
   end loop;
  end if;
 elsif tg_table_name='essay_assignments' then
  if new_status='active' and (old_status is distinct from 'active' or before_row->>'corrector_id' is distinct from after_row->>'corrector_id') then
   select e.student_id into student from public.essays e where e.id=new.essay_id;
   perform public.ensure_professional_conversation(student,new.corrector_id,'essay_correction');
   if new.corrector_id<>student and new.corrector_id is distinct from auth.uid() and public.professional_conversation_enabled(new.corrector_id,'essay_correction') then
    perform public.enqueue_notification(new.corrector_id,'professional:essay-assigned:'||new.id||':'||gen_random_uuid(),'professional_essay','Redação atribuída a você','Uma redação foi atribuída à sua conta. Consulte a correção na plataforma.','/corrector/redacoes/'||new.id);
   end if;
  end if;
 elsif tg_table_name='interactive_monitoring_questions' then
  if tg_op='INSERT' then
   select s.created_by into professional from public.interactive_monitoring_sessions s where s.id=new.session_id;
   if professional<>new.student_id and public.professional_conversation_enabled(professional,'interactive') then
    perform public.ensure_professional_conversation(new.student_id,professional,'interactive');
    perform public.enqueue_notification(professional,'professional:interactive-question:'||new.id,'professional_question','Nova dúvida na monitoria interativa','Um aluno enviou uma pergunta para uma sessão sua. Consulte a pergunta na plataforma.','/monitoria-interativa');
   end if;
  end if;
 elsif tg_table_name='student_general_questions' then
  if tg_op='INSERT' and new_status='pending' then
   for r in select distinct m.profile_id from public.interactive_monitor_profiles m join public.interactive_monitor_subjects a on a.monitor_id=m.profile_id
    where m.is_enabled and a.subject_id=new.subject_id and m.profile_id<>new.student_id loop
    perform public.enqueue_notification(r.profile_id,'professional:general-question:'||new.id,'professional_question','Nova dúvida da sua disciplina','Uma pergunta da sua disciplina está aguardando resposta. Confira a central de dúvidas.','/monitoria-interativa');
   end loop;
  elsif new_status='answered' and old_status is distinct from 'answered' then
   perform public.ensure_professional_conversation(new.student_id,new.answered_by,'interactive');
  end if;
 end if;
 return new;
end; $$;
revoke all on function public.enqueue_professional_work_event() from public,anon,authenticated;
do $$ declare t text; begin
 foreach t in array array['monitoring_availability_slots','accompaniment_bookings','mentorship_session_requests','mentorship_sessions','mentorship_enrollments','private_lesson_requests','essays','essay_assignments','interactive_monitoring_questions','student_general_questions'] loop
  execute format('drop trigger if exists professional_work_event on public.%I',t);
  execute format('create trigger professional_work_event after insert or update on public.%I for each row execute function public.enqueue_professional_work_event()',t);
 end loop;
end $$;

-- Avoid the old manual in-app-only duplicates. Transactional triggers now
-- create the equivalent events with the configured email/in-app preferences.
create or replace function public.skip_legacy_appointment_notice()
returns trigger language plpgsql set search_path='' as $$
begin
 if new.event_key is null and new.notification_type in ('monitoring_confirmed','monitoring_cancelled','monitoring_rescheduled','appointment_changed') then return null; end if;
 return new;
end; $$;
drop trigger if exists skip_legacy_appointment_notice on public.user_notifications;
create trigger skip_legacy_appointment_notice before insert on public.user_notifications for each row execute function public.skip_legacy_appointment_notice();

-- Establish inbox relationships for existing students without sending
-- historical notifications. Disabled/inactive professionals are excluded.
insert into public.professional_conversations(student_id,professional_id,service)
select distinct a.student_id,a.professional_id,a.service from (
 select s.booked_by as student_id,s.created_by as professional_id,'essay_monitoring'::text as service from public.monitoring_availability_slots s where s.status in ('booked','cancelled')
 union all select e.student_id,a.corrector_id,'essay_correction' from public.essay_assignments a join public.essays e on e.id=a.essay_id where a.status in ('active','completed')
 union all select e.student_id,e.mentor_id,'mentorship' from public.mentorship_enrollments e where e.status='active'
 union all select r.student_id,r.mentor_id,'mentorship' from public.mentorship_session_requests r
 union all select b.student_id,b.monitor_id,'simulado' from public.accompaniment_bookings b
 union all select r.student_id,r.teacher_id,'lesson' from public.private_lesson_requests r
 union all select q.student_id,s.created_by,'interactive' from public.interactive_monitoring_questions q join public.interactive_monitoring_sessions s on s.id=q.session_id
 union all select q.student_id,q.answered_by,'interactive' from public.student_general_questions q where q.status='answered'
) a where a.student_id is not null and a.professional_id is not null and a.student_id<>a.professional_id
 and public.professional_conversation_enabled(a.professional_id,a.service)
on conflict(student_id,professional_id,service) do nothing;

create or replace function public.enqueue_professional_appointment_reminders()
returns integer language plpgsql security definer set search_path='' as $$
declare r record; n integer:=0; today date:=(now() at time zone 'America/Recife')::date;
begin
 for r in
  select 'essay_monitoring'::text as service,s.id,s.created_by as professional_id,s.starts_at,'Monitoria de redação'::text as title,'/corrector/monitoria'::text as href from public.monitoring_availability_slots s where s.status='booked'
  union all select 'simulado',b.id,b.monitor_id,s.starts_at,'Correção de simulado','/acompanhamento-monitor' from public.accompaniment_bookings b join public.accompaniment_availability_slots s on s.id=b.slot_id where b.status='scheduled'
  union all select 'mentorship',s.id,e.mentor_id,s.scheduled_at,'Mentoria','/mentor/agenda' from public.mentorship_sessions s join public.mentorship_enrollments e on e.id=s.enrollment_id where s.status='scheduled' and e.status='active'
  union all select 'lesson',l.id,l.teacher_id,l.requested_at,'Aula particular','/professor' from public.private_lesson_requests l where l.status in ('accepted','scheduled')
  union all select 'interactive',s.id,s.created_by,s.starts_at,'Monitoria interativa','/monitoria-interativa' from public.interactive_monitoring_sessions s where s.status='scheduled'
 loop
  if r.starts_at>now() and (r.starts_at at time zone 'America/Recife')::date between today and today+1 and public.professional_conversation_enabled(r.professional_id,r.service) then
   perform public.enqueue_notification(r.professional_id,'professional:reminder:'||r.service||':'||r.id||':'||extract(epoch from r.starts_at)::bigint,
    'professional_reminder','Lembrete: '||r.title,'Você tem um atendimento agendado para '||to_char(r.starts_at at time zone 'America/Recife','DD/MM/YYYY às HH24:MI')||'. Confira sua agenda.',r.href,r.starts_at);
   n:=n+1;
  end if;
 end loop;
 return n;
end; $$;
revoke all on function public.enqueue_professional_appointment_reminders() from public,anon,authenticated;
grant execute on function public.enqueue_professional_appointment_reminders() to service_role;

-- Scoped worker to deliver new operational emails after successful app
-- actions without draining unrelated payment and marketing emails.
create or replace function public.claim_professional_notification_email()
returns setof public.user_notifications language plpgsql security definer set search_path='' as $$
begin
 update public.user_notifications set email_status='disabled',email_error='Aviso expirado antes do envio.',email_claim_until=null,email_retryable=false
 where event_key like 'professional:%' and email_status='pending' and email_expires_at<=now() and (email_claim_until is null or email_claim_until<=now());
 update public.user_notifications set email_status='failed',email_error='Envio inconclusivo. Confira o registro no Resend antes de reenviar.',email_claim_until=null,email_retryable=false
 where event_key like 'professional:%' and email_status='pending' and email_claim_until<=now() and email_last_attempt_at<now()-interval '23 hours';
 return query with pick as (
  select id from public.user_notifications where event_key like 'professional:%' and email_status='pending' and email_next_attempt_at<=now()
   and (email_claim_until is null or email_claim_until<=now()) and (email_expires_at is null or email_expires_at>now())
  order by created_at,id limit 1 for update skip locked
 ) update public.user_notifications x set email_claim_until=now()+interval '2 minutes',
 email_last_attempt_at=now(),email_attempt_count=x.email_attempt_count+1 from pick where x.id=pick.id returning x.*;
end; $$;
revoke all on function public.claim_professional_notification_email() from public,anon,authenticated;
grant execute on function public.claim_professional_notification_email() to service_role;

commit;
