-- Additive education upgrade. Legacy modules without a subject remain in "Conteúdo geral".
create table public.course_subjects (
 id uuid primary key default gen_random_uuid(),
 course_id uuid not null references public.courses(id) on delete cascade,
 title text not null check(length(btrim(title)) between 1 and 160),
 area text not null default '' check(length(area)<=100),
 description text not null default '' check(length(description)<=2000),
 color text not null default '#367A84' check(color ~ '^#[0-9a-fA-F]{6}$'),
 sort_order integer not null default 0 check(sort_order>=0),
 status public.publication_status not null default 'published',
 unique(id,course_id)
);
create index course_subject_course_idx on public.course_subjects(course_id,sort_order);
alter table public.course_subjects enable row level security;
revoke all on public.course_subjects from anon,authenticated;
grant select,insert,update,delete on public.course_subjects to authenticated;
create policy course_subject_read on public.course_subjects for select to authenticated using (
 (select public.is_admin()) or public.is_active_course_instructor(course_id) or
 (status='published' and public.has_active_enrollment(course_id)));
create policy course_subject_admin on public.course_subjects for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
alter table public.course_modules add column subject_id uuid,
 add column content_category text not null default 'lessons' check(content_category in ('lessons','materials','questions','announcements','activities'));
alter table public.course_modules add constraint course_modules_subject_course_fk foreign key(subject_id,course_id) references public.course_subjects(id,course_id) on delete restrict;
create index course_modules_subject_idx on public.course_modules(subject_id);
alter table public.course_materials add column subject_id uuid;
alter table public.course_materials add constraint course_materials_subject_course_fk foreign key(subject_id,course_id) references public.course_subjects(id,course_id) on delete restrict;
create index course_materials_subject_idx on public.course_materials(subject_id);
alter table public.live_classes add column subject_id uuid;
alter table public.live_classes add constraint live_classes_subject_course_fk foreign key(subject_id,course_id) references public.course_subjects(id,course_id) on delete restrict;
create index live_classes_subject_idx on public.live_classes(subject_id);

-- Explicit subject-only permission; legacy course instructors retain their current access.
alter table public.course_instructors add column subject_only boolean not null default false;
create table public.course_subject_instructors (
 course_id uuid not null, subject_id uuid not null, instructor_id uuid not null,
 primary key(subject_id,instructor_id),
 foreign key(subject_id,course_id) references public.course_subjects(id,course_id) on delete cascade,
 foreign key(course_id,instructor_id) references public.course_instructors(course_id,instructor_id) on delete cascade
);
create index course_subject_instructor_idx on public.course_subject_instructors(instructor_id,course_id);
alter table public.course_subject_instructors enable row level security;
revoke all on public.course_subject_instructors from anon,authenticated;
grant select,insert,update,delete on public.course_subject_instructors to authenticated;
create policy subject_assignment_read on public.course_subject_instructors for select to authenticated using ((select public.is_admin()) or instructor_id=(select auth.uid()));
create policy subject_assignment_admin on public.course_subject_instructors for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create function public.can_edit_course_subject(p_course uuid,p_subject uuid) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and (public.is_admin() or exists(
 select 1 from public.course_instructors i where i.course_id=p_course and i.instructor_id=auth.uid() and i.active and
 (not i.subject_only or exists(select 1 from public.course_subject_instructors a where a.course_id=p_course and a.subject_id=p_subject and a.instructor_id=auth.uid()))));
$$;
revoke all on function public.can_edit_course_subject(uuid,uuid) from public,anon;
grant execute on function public.can_edit_course_subject(uuid,uuid) to authenticated;
drop policy modules_instructors_insert on public.course_modules;
create policy modules_instructors_insert on public.course_modules for insert to authenticated with check(public.can_edit_course_subject(course_id,subject_id));
drop policy modules_instructors_update on public.course_modules;
create policy modules_instructors_update on public.course_modules for update to authenticated using(public.can_edit_course_subject(course_id,subject_id)) with check(public.can_edit_course_subject(course_id,subject_id));
drop policy modules_read_course_members on public.course_modules;
create policy modules_read_course_members on public.course_modules for select to authenticated using(public.can_edit_course_subject(course_id,subject_id) or
 (public.has_active_enrollment(course_id) and status='published' and (available_at is null or available_at<=now()) and
 (subject_id is null or exists(select 1 from public.course_subjects cs where cs.id=subject_id and cs.status='published'))));
drop policy lessons_instructors_insert on public.course_lessons;
create policy lessons_instructors_insert on public.course_lessons for insert to authenticated with check(exists(select 1 from public.course_modules m where m.id=module_id and public.can_edit_course_subject(m.course_id,m.subject_id)));
drop policy lessons_instructors_update on public.course_lessons;
create policy lessons_instructors_update on public.course_lessons for update to authenticated using(exists(select 1 from public.course_modules m where m.id=module_id and public.can_edit_course_subject(m.course_id,m.subject_id))) with check(exists(select 1 from public.course_modules m where m.id=module_id and public.can_edit_course_subject(m.course_id,m.subject_id)));
drop policy lessons_read_course_members on public.course_lessons;
create policy lessons_read_course_members on public.course_lessons for select to authenticated using(
 exists(select 1 from public.course_modules m where m.id=module_id and (public.can_edit_course_subject(m.course_id,m.subject_id) or
 (public.has_active_enrollment(m.course_id) and course_lessons.status='published' and (course_lessons.available_at is null or course_lessons.available_at<=now())))));
-- A linked lesson determines its subject; a standalone resource uses its chosen subject.
create function public.can_edit_course_resource(p_course uuid,p_subject uuid,p_lesson uuid) returns boolean language sql stable security invoker set search_path='' as $$
 select case when p_lesson is null then public.can_edit_course_subject(p_course,p_subject)
 else exists(select 1 from public.course_lessons l join public.course_modules m on m.id=l.module_id where l.id=p_lesson and m.course_id=p_course and public.can_edit_course_subject(m.course_id,m.subject_id)) end
$$;
revoke all on function public.can_edit_course_resource(uuid,uuid,uuid) from public,anon;
grant execute on function public.can_edit_course_resource(uuid,uuid,uuid) to authenticated;
drop policy materials_instructors_insert on public.course_materials;
create policy materials_instructors_insert on public.course_materials for insert to authenticated with check(public.can_edit_course_resource(course_id,subject_id,lesson_id));
drop policy materials_instructors_update on public.course_materials;
create policy materials_instructors_update on public.course_materials for update to authenticated using(public.can_edit_course_resource(course_id,subject_id,lesson_id)) with check(public.can_edit_course_resource(course_id,subject_id,lesson_id));
drop policy materials_read_course_members on public.course_materials;
create policy materials_read_course_members on public.course_materials for select to authenticated using(public.can_edit_course_resource(course_id,subject_id,lesson_id) or
 (public.has_active_enrollment(course_id) and status='published' and
 (case when lesson_id is not null then exists(select 1 from public.course_lessons l where l.id=lesson_id) else subject_id is null or exists(select 1 from public.course_subjects cs where cs.id=subject_id and cs.status='published') end)));
drop policy live_classes_instructors_insert on public.live_classes;
create policy live_classes_instructors_insert on public.live_classes for insert to authenticated with check(public.can_edit_course_resource(course_id,subject_id,lesson_id));
drop policy live_classes_instructors_update on public.live_classes;
create policy live_classes_instructors_update on public.live_classes for update to authenticated using(public.can_edit_course_resource(course_id,subject_id,lesson_id)) with check(public.can_edit_course_resource(course_id,subject_id,lesson_id));
drop policy live_classes_read_course_members on public.live_classes;
create policy live_classes_read_course_members on public.live_classes for select to authenticated using(public.can_edit_course_resource(course_id,subject_id,lesson_id) or
 (public.has_active_enrollment(course_id) and status='published' and starts_at>now()-interval '1 day' and
 (case when lesson_id is not null then exists(select 1 from public.course_lessons l where l.id=lesson_id) else subject_id is null or exists(select 1 from public.course_subjects cs where cs.id=subject_id and cs.status='published') end)));

-- Separate interactive and individual settings/wallets.
create table public.monitoring_service_settings(
 singleton boolean primary key default true check(singleton),
 interactive_requires_credit boolean not null default false,
 interactive_weekly_limit integer check(interactive_weekly_limit between 1 and 1000),
 interactive_pending_limit integer check(interactive_pending_limit between 1 and 1000),
 individual_cancel_hours integer not null default 0 check(individual_cancel_hours between 0 and 168),
 individual_daily_limit integer not null default 12 check(individual_daily_limit between 1 and 48),
 individual_default_pay numeric(10,2) not null default 0 check(individual_default_pay>=0)
);
insert into public.monitoring_service_settings(singleton) values(true);
alter table public.monitoring_service_settings enable row level security;
revoke all on public.monitoring_service_settings from anon,authenticated;
grant select,update on public.monitoring_service_settings to authenticated;
create policy monitoring_settings_read on public.monitoring_service_settings for select to authenticated using(true);
create policy monitoring_settings_admin on public.monitoring_service_settings for update to authenticated using((select public.is_admin())) with check((select public.is_admin()));

create table public.individual_monitoring_wallet_transactions(
 id uuid primary key default gen_random_uuid(),student_id uuid not null references public.profiles(id),
 amount_delta integer not null check(amount_delta<>0), transaction_type text not null check(transaction_type in ('purchase','debit','refund','adjustment')),
 description text not null,payment_id uuid references public.billing_payments(id),idempotency_key text not null unique,created_by uuid references public.profiles(id),created_at timestamptz not null default now()
);
create index individual_wallet_student_idx on public.individual_monitoring_wallet_transactions(student_id,created_at desc);
alter table public.individual_monitoring_wallet_transactions enable row level security;
revoke all on public.individual_monitoring_wallet_transactions from anon,authenticated;
grant select on public.individual_monitoring_wallet_transactions to authenticated;
create policy individual_wallet_read on public.individual_monitoring_wallet_transactions for select to authenticated using(student_id=(select auth.uid()) or (select public.is_admin()));
alter table public.billing_products add column individual_monitoring_credits integer not null default 0 check(individual_monitoring_credits>=0);
alter table public.billing_payments add column individual_monitoring_credits_snapshot integer not null default 0 check(individual_monitoring_credits_snapshot>=0);
do $$ declare c text; begin
 select conname into c from pg_constraint where conrelid='public.billing_products'::regclass and contype='c' and pg_get_constraintdef(oid) like '%essay_subscription%' and pg_get_constraintdef(oid) like '%course_bundle%';
 if c is null then raise exception 'Billing product constraint not found'; end if;
 execute format('alter table public.billing_products drop constraint %I',c);
end $$;
alter table public.billing_products add constraint product_kind_wallets_v7 check(
 (product_type='essay_subscription' and course_id is null and bundle_id is null and essay_credits>0 and monitoring_credits=0 and mentorship_credits=0 and accompaniment_credits=0 and private_lesson_credits=0 and interactive_monitoring_credits=0 and individual_monitoring_credits=0 and interval_unit is not null)
 or (product_type='essay_credit_pack' and course_id is null and bundle_id is null and essay_credits+monitoring_credits+mentorship_credits+accompaniment_credits+private_lesson_credits+interactive_monitoring_credits+individual_monitoring_credits>0 and interval_unit is null)
 or (product_type='mentorship_credit_pack' and course_id is null and bundle_id is null and essay_credits=0 and monitoring_credits=0 and mentorship_credits>0 and accompaniment_credits=0 and private_lesson_credits=0 and interactive_monitoring_credits=0 and individual_monitoring_credits=0 and interval_unit is null)
 or (product_type='course_subscription' and course_id is not null and bundle_id is null and interval_unit is not null)
 or (product_type='course_bundle' and course_id is null and bundle_id is not null and essay_credits=0 and monitoring_credits=0 and mentorship_credits=0 and accompaniment_credits=0 and private_lesson_credits=0 and interactive_monitoring_credits=0 and individual_monitoring_credits=0 and interval_unit is not null)
);
create function public.snapshot_individual_wallet() returns trigger language plpgsql security definer set search_path='' as $$
begin select individual_monitoring_credits into new.individual_monitoring_credits_snapshot from public.billing_products where id=new.product_id;
 new.individual_monitoring_credits_snapshot:=coalesce(new.individual_monitoring_credits_snapshot,0);return new;end;$$;
revoke all on function public.snapshot_individual_wallet() from public,anon,authenticated;
create trigger zzzz_snapshot_individual_wallet before insert or update of product_id on public.billing_payments for each row execute function public.snapshot_individual_wallet();
create function public.grant_individual_wallet() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status='paid' and new.individual_monitoring_credits_snapshot>0 then
 perform pg_advisory_xact_lock(hashtextextended(new.student_id::text,8815));
 insert into public.individual_monitoring_wallet_transactions(student_id,amount_delta,transaction_type,description,payment_id,idempotency_key) 
 values(new.student_id,new.individual_monitoring_credits_snapshot,'purchase','Monitoria individual: '||new.product_title_snapshot,new.id,'individual-payment:'||new.id) on conflict(idempotency_key) do nothing;
 end if;return new;
end;$$;
revoke all on function public.grant_individual_wallet() from public,anon,authenticated;
create trigger grant_individual_wallet after insert or update of status on public.billing_payments for each row execute function public.grant_individual_wallet();
create function public.admin_adjust_individual_monitoring_credits(target_student_id uuid,credits_delta integer,adjustment_reason text,request_key text) returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not public.is_admin() then raise exception 'Acesso negado.';end if;
 if credits_delta is null or credits_delta=0 or abs(credits_delta)>500 or length(btrim(coalesce(adjustment_reason,''))) not between 4 and 240 or length(coalesce(request_key,'')) not between 1 and 100 then raise exception 'Ajuste inválido.';end if;
 if not exists(select 1 from public.profiles where id=target_student_id and role='student') or partner_private.is_partner(target_student_id) then raise exception 'Aluno indisponível.';end if;
 perform pg_advisory_xact_lock(hashtextextended(target_student_id::text,8815));
 if exists(select 1 from public.individual_monitoring_wallet_transactions where idempotency_key='individual-adjust:'||request_key) then return;end if;
 if (select coalesce(sum(amount_delta),0) from public.individual_monitoring_wallet_transactions where student_id=target_student_id)+credits_delta<0 then raise exception 'Saldo insuficiente.';end if;
 insert into public.individual_monitoring_wallet_transactions(student_id,amount_delta,transaction_type,description,idempotency_key,created_by) values(target_student_id,credits_delta,'adjustment',adjustment_reason,'individual-adjust:'||request_key,auth.uid());
end;$$;
revoke all on function public.admin_adjust_individual_monitoring_credits(uuid,integer,text,text) from public,anon;
grant execute on function public.admin_adjust_individual_monitoring_credits(uuid,integer,text,text) to authenticated;

CREATE OR REPLACE FUNCTION public.student_credit_balances()
 RETURNS TABLE(kind text, balance bigint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select 'essay'::text,coalesce(sum(amount_delta),0) from public.essay_credit_transactions where student_id=auth.uid()
 union all select 'monitoring',coalesce(sum(amount_delta),0) from public.monitoring_wallet_transactions where student_id=auth.uid()
 union all select 'mentorship',coalesce(sum(amount_delta),0) from public.mentorship_credit_transactions where student_id=auth.uid()
 union all select 'simulado',coalesce(sum(amount_delta),0) from public.accompaniment_wallet_transactions where student_id=auth.uid()
 union all select 'lesson',coalesce(sum(amount_delta),0) from public.private_lesson_wallet_transactions where student_id=auth.uid()
 union all select 'interactive',coalesce(sum(amount_delta),0) from public.interactive_monitoring_wallet_transactions where student_id=auth.uid()
 union all select 'individual',coalesce(sum(amount_delta),0) from public.individual_monitoring_wallet_transactions where student_id=auth.uid();
$function$
;

CREATE OR REPLACE FUNCTION public.student_credit_ledger(target_offset integer DEFAULT 0)
 RETURNS TABLE(kind text, id uuid, amount_delta integer, description text, created_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select * from (
 select 'essay'::text kind,id,amount_delta,description,created_at from public.essay_credit_transactions where student_id=auth.uid()
 union all select 'monitoring',id,amount_delta,description,created_at from public.monitoring_wallet_transactions where student_id=auth.uid()
 union all select 'mentorship',id,amount_delta,description,created_at from public.mentorship_credit_transactions where student_id=auth.uid()
 union all select 'simulado',id,amount_delta,description,created_at from public.accompaniment_wallet_transactions where student_id=auth.uid()
 union all select 'lesson',id,amount_delta,description,created_at from public.private_lesson_wallet_transactions where student_id=auth.uid()
 union all select 'interactive',id,amount_delta,description,created_at from public.interactive_monitoring_wallet_transactions where student_id=auth.uid()
 union all select 'individual',id,amount_delta,description,created_at from public.individual_monitoring_wallet_transactions where student_id=auth.uid()
 ) l order by l.created_at desc,l.id desc limit 51 offset greatest(0,coalesce(target_offset,0));
$function$
;

CREATE OR REPLACE FUNCTION public.submit_interactive_monitoring_question(target_session_id uuid, question_text text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := (select auth.uid());
  session_row public.interactive_monitoring_sessions%rowtype;
  current_balance bigint;
  created_question_id uuid;
  debit_id uuid;
  cfg public.monitoring_service_settings%rowtype;
begin
  if actor is null or partner_private.is_partner(actor) then
    raise exception 'Entre na plataforma para enviar uma pergunta.';
  end if;

  if not exists (
    select 1 from public.profiles p
    where p.id = actor and p.role = 'student'::public.app_role
  ) then
    raise exception 'Apenas alunos podem enviar perguntas.';
  end if;

  if question_text is null
     or length(btrim(question_text)) < 5
     or length(question_text) > 2000 then
    raise exception 'A pergunta deve ter entre 5 e 2.000 caracteres.';
  end if;

  select * into session_row
  from public.interactive_monitoring_sessions
  where id = target_session_id
  for share;

  if not found
     or session_row.status <> 'scheduled'
     or session_row.starts_at <= now() then
    raise exception 'O prazo para enviar perguntas desta sessão foi encerrado.';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(actor::text, 8712)
  );

  select * into cfg from public.monitoring_service_settings where singleton;
  if cfg.interactive_pending_limit is not null and (select count(*) from public.interactive_monitoring_questions where student_id=actor and status='pending')>=cfg.interactive_pending_limit then raise exception 'Limite de dúvidas pendentes atingido.'; end if;
  if cfg.interactive_weekly_limit is not null and (select count(*) from public.interactive_monitoring_questions where student_id=actor and created_at>=date_trunc('week',now() at time zone 'America/Recife') at time zone 'America/Recife')>=cfg.interactive_weekly_limit then raise exception 'Limite semanal atingido.';end if;
  if cfg.interactive_requires_credit then
  select coalesce(sum(amount_delta), 0) into current_balance
  from public.interactive_monitoring_wallet_transactions
  where student_id = actor;

  if current_balance < 1 then
    raise exception 'Você não possui créditos de monitoria interativa disponíveis.';
  end if;

  insert into public.interactive_monitoring_wallet_transactions (
    student_id, amount_delta, transaction_type, description, idempotency_key
  ) values (
    actor, -1, 'debit',
    'Pergunta enviada para a sessão: ' || session_row.title,
    'interactive-question:' || gen_random_uuid()::text
  ) returning id into debit_id;

  end if;
  insert into public.interactive_monitoring_questions (
    session_id, student_id, question, wallet_transaction_id
  ) values (
    target_session_id, actor, btrim(question_text), debit_id
  ) returning id into created_question_id;

  return created_question_id;
end;
$function$
;
create table public.individual_monitoring_slots(
 id uuid primary key default gen_random_uuid(), monitor_id uuid not null references public.profiles(id),
 subject_id uuid not null references public.private_lesson_subjects(id), starts_at timestamptz not null,
 ends_at timestamptz generated always as ((starts_at at time zone 'UTC' + interval '30 minutes') at time zone 'UTC') stored,
 status text not null default 'available' check(status in ('available','booked','completed','cancelled','no_show')),
 student_id uuid references public.profiles(id), topic text, student_message text,
 meeting_url text not null check(meeting_url ~ '^https://meet\.google\.com/[a-z]{3}-[a-z]{4}-[a-z]{3}$'),

 booked_at timestamptz, feedback text, audio_url text, audio_path text, updated_at timestamptz not null default now(),
 check((status='available' and student_id is null) or status='cancelled' or student_id is not null)
);
create index individual_slots_monitor_time on public.individual_monitoring_slots(monitor_id,starts_at);
create index individual_slots_student_time on public.individual_monitoring_slots(student_id,starts_at);
create index individual_slots_available on public.individual_monitoring_slots(starts_at,subject_id) where status='available';
alter table public.individual_monitoring_slots enable row level security;
revoke all on public.individual_monitoring_slots from anon,authenticated;
grant select on public.individual_monitoring_slots to authenticated;
create policy individual_slots_read on public.individual_monitoring_slots for select to authenticated using((select public.is_admin()) or student_id=(select auth.uid()) or monitor_id=(select auth.uid()));

create table public.individual_monitoring_compensation(
 slot_id uuid primary key references public.individual_monitoring_slots(id), monitor_id uuid not null references public.profiles(id),
 amount numeric(10,2) not null check(amount>=0)
);
alter table public.individual_monitoring_compensation enable row level security;
revoke all on public.individual_monitoring_compensation from anon,authenticated;
grant select on public.individual_monitoring_compensation to authenticated;
create policy individual_compensation_read on public.individual_monitoring_compensation for select to authenticated using(monitor_id=(select auth.uid()) or (select public.is_admin()));
create index individual_compensation_monitor_idx on public.individual_monitoring_compensation(monitor_id);
create function public.individual_monitoring_conflict(p_actor uuid,p_start timestamptz,p_end timestamptz,p_exclude uuid default null) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.individual_monitoring_slots s where s.id is distinct from p_exclude and s.status in ('available','booked','completed') and (s.monitor_id=p_actor or s.student_id=p_actor) and s.starts_at<p_end and s.ends_at>p_start)
 or exists(select 1 from public.interactive_monitoring_sessions s where s.created_by=p_actor and s.status='scheduled' and s.starts_at<p_end and s.ends_at>p_start)
 or exists(select 1 from public.monitoring_availability_slots s where (s.created_by=p_actor or s.booked_by=p_actor) and s.status='booked' and s.starts_at<p_end and s.ends_at>p_start)
 or exists(select 1 from public.private_lesson_requests r where (r.teacher_id=p_actor or r.student_id=p_actor) and r.status in ('accepted','scheduled') and r.requested_at<p_end and r.requested_at+interval '1 hour'>p_start);
$$;
revoke all on function public.individual_monitoring_conflict(uuid,timestamptz,timestamptz,uuid) from public,anon,authenticated;

create function public.create_individual_monitoring_slots(p_subject uuid,p_start timestamptz,p_weeks integer,p_meeting text) returns integer language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid(); st timestamptz; n integer:=0; cfg public.monitoring_service_settings%rowtype;
begin
 if a is null or not exists(select 1 from public.interactive_monitor_profiles m join public.interactive_monitor_subjects s on s.monitor_id=m.profile_id join public.private_lesson_subjects d on d.id=s.subject_id where m.profile_id=a and m.is_enabled and d.is_active and s.subject_id=p_subject) then raise exception 'Disciplina não autorizada.';end if;
 if p_start is null or p_start<=now() or p_start>now()+interval '90 days' or p_weeks is null or p_weeks not between 1 and 12 or p_meeting is null or p_meeting !~ '^https://meet\.google\.com/[a-z]{3}-[a-z]{4}-[a-z]{3}$' then raise exception 'Revise horário, repetição e link do Google Meet.';end if;
 if extract(minute from p_start at time zone 'America/Recife')::int not in (0,30) or extract(second from p_start)<>0 then raise exception 'Escolha intervalos de 30 minutos.';end if;
 select * into cfg from public.monitoring_service_settings where singleton;
 perform pg_advisory_xact_lock(hashtextextended(a::text,8815));
 for i in 0..p_weeks-1 loop
 st:=p_start+i*interval '7 days';
 if public.individual_monitoring_conflict(a,st,st+interval '30 minutes') then raise exception 'Há conflito de agenda em %.',st;end if;
 if (select count(*) from public.individual_monitoring_slots where monitor_id=a and status in ('available','booked','completed') and (starts_at at time zone 'America/Recife')::date=(st at time zone 'America/Recife')::date)>=cfg.individual_daily_limit then raise exception 'Limite diário atingido.';end if;
 insert into public.individual_monitoring_slots(monitor_id,subject_id,starts_at,meeting_url) values(a,p_subject,st,p_meeting);n:=n+1;
 end loop;return n;
end;$$;
revoke all on function public.create_individual_monitoring_slots(uuid,timestamptz,integer,text) from public,anon;
grant execute on function public.create_individual_monitoring_slots(uuid,timestamptz,integer,text) to authenticated;

create function public.list_individual_monitoring_slots() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a uuid:=auth.uid();
begin
 if a is null or not exists(select 1 from public.profiles where id=a and role='student') or partner_private.is_partner(a) then raise exception 'Acesso indisponível.';end if;
 return coalesce((select jsonb_agg(to_jsonb(t) order by t.starts_at) from (
 select s.id,s.subject_id,d.name subject_name,p.full_name monitor_name,s.starts_at,s.ends_at from public.individual_monitoring_slots s
 join public.interactive_monitor_profiles m on m.profile_id=s.monitor_id and m.is_enabled
 join public.interactive_monitor_subjects ms on ms.monitor_id=s.monitor_id and ms.subject_id=s.subject_id
 join public.private_lesson_subjects d on d.id=s.subject_id and d.is_active join public.profiles p on p.id=s.monitor_id
 where s.status='available' and s.starts_at>now() and s.starts_at<=now()+interval '30 days' order by s.starts_at limit 250
 )t),'[]'::jsonb);
end;$$;
revoke all on function public.list_individual_monitoring_slots() from public,anon;
grant execute on function public.list_individual_monitoring_slots() to authenticated;

create function public.book_individual_monitoring(p_slot uuid,p_topic text,p_message text) returns void language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid(); s public.individual_monitoring_slots%rowtype; cfg public.monitoring_service_settings%rowtype;
begin
 if a is null or not exists(select 1 from public.profiles where id=a and role='student') or partner_private.is_partner(a) then raise exception 'Acesso negado.';end if;
 if length(btrim(coalesce(p_topic,''))) not between 2 and 160 or length(coalesce(p_message,''))>2000 then raise exception 'Informe o assunto e revise a mensagem.';end if;
 select * into s from public.individual_monitoring_slots where id=p_slot;
 if not found or s.monitor_id=a then raise exception 'Horário indisponível.';end if;
 -- Lock both participants in consistent order.
 perform pg_advisory_xact_lock(hashtextextended(least(a::text,s.monitor_id::text),8815));
 perform pg_advisory_xact_lock(hashtextextended(greatest(a::text,s.monitor_id::text),8815));
 select * into s from public.individual_monitoring_slots where id=p_slot for update;
 if s.status<>'available' or s.starts_at<=now() or not exists(select 1 from public.interactive_monitor_profiles m join public.interactive_monitor_subjects ms on ms.monitor_id=m.profile_id where m.profile_id=s.monitor_id and m.is_enabled and ms.subject_id=s.subject_id) then raise exception 'Horário indisponível.';end if;
 if public.individual_monitoring_conflict(a,s.starts_at,s.ends_at,p_slot) or public.individual_monitoring_conflict(s.monitor_id,s.starts_at,s.ends_at,p_slot) then raise exception 'Há conflito com outro atendimento.';end if;
 if (select coalesce(sum(amount_delta),0) from public.individual_monitoring_wallet_transactions where student_id=a)<1 then raise exception 'Saldo de monitoria individual insuficiente.';end if;
 select * into cfg from public.monitoring_service_settings where singleton;
 update public.individual_monitoring_slots set status='booked',student_id=a,topic=btrim(p_topic),student_message=left(coalesce(p_message,''),2000),booked_at=now(),updated_at=now() where id=p_slot;
 insert into public.individual_monitoring_compensation(slot_id,monitor_id,amount) values(p_slot,s.monitor_id,cfg.individual_default_pay);
 insert into public.individual_monitoring_wallet_transactions(student_id,amount_delta,transaction_type,description,idempotency_key,created_by) values(a,-1,'debit','Monitoria individual agendada','individual-book:'||p_slot,a);
end;$$;
revoke all on function public.book_individual_monitoring(uuid,text,text) from public,anon;
grant execute on function public.book_individual_monitoring(uuid,text,text) to authenticated;

create function public.cancel_individual_monitoring(p_slot uuid) returns void language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid(); s public.individual_monitoring_slots%rowtype; cfg public.monitoring_service_settings%rowtype;
begin
 select * into s from public.individual_monitoring_slots where id=p_slot;
 if a is null or not found or not (a=s.monitor_id or a is not distinct from s.student_id or public.is_admin()) then raise exception 'Acesso negado.';end if;
 if s.student_id is not null then perform pg_advisory_xact_lock(hashtextextended(least(s.student_id::text,s.monitor_id::text),8815));perform pg_advisory_xact_lock(hashtextextended(greatest(s.student_id::text,s.monitor_id::text),8815));else perform pg_advisory_xact_lock(hashtextextended(s.monitor_id::text,8815));end if;
 select * into s from public.individual_monitoring_slots where id=p_slot for update;
 if not (a=s.monitor_id or a is not distinct from s.student_id or public.is_admin()) or s.status not in ('booked','available') then raise exception 'Agendamento não pode ser cancelado.';end if;
 select * into cfg from public.monitoring_service_settings where singleton;
 if a=s.student_id and s.starts_at<=now()+cfg.individual_cancel_hours*interval '1 hour' then raise exception 'Prazo de cancelamento encerrado.';end if;
 update public.individual_monitoring_slots set status='cancelled',updated_at=now() where id=p_slot;
 if s.student_id is not null then insert into public.individual_monitoring_wallet_transactions(student_id,amount_delta,transaction_type,description,idempotency_key,created_by) values(s.student_id,1,'refund','Monitoria individual cancelada','individual-cancel:'||p_slot,a) on conflict(idempotency_key) do nothing;end if;
end;$$;
revoke all on function public.cancel_individual_monitoring(uuid) from public,anon;
grant execute on function public.cancel_individual_monitoring(uuid) to authenticated;

create function public.complete_individual_monitoring(p_slot uuid,p_outcome text,p_feedback text,p_audio text default null,p_audio_path text default null) returns void language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid(); s public.individual_monitoring_slots%rowtype;
begin
 select * into s from public.individual_monitoring_slots where id=p_slot for update;
 if a is null or not found or (s.monitor_id<>a and not public.is_admin()) or s.status not in ('booked','completed','no_show') or (s.status<>'booked' and s.status<>p_outcome) or s.starts_at>now() then raise exception 'Atendimento indisponível.';end if;
 if p_outcome is null or p_outcome not in ('completed','no_show') or length(coalesce(p_feedback,''))>5000 or (p_outcome='completed' and length(btrim(coalesce(p_feedback,'')))<2) or (p_audio is not null and p_audio !~ '^https://[^[:space:]]+$') then raise exception 'Revise a devolutiva.';end if;
 if p_audio_path is not null and (split_part(p_audio_path,'/',1)<>p_slot::text or not exists(select 1 from storage.objects where bucket_id='individual-monitoring-audio' and name=p_audio_path)) then raise exception 'Áudio inválido.';end if;
 update public.individual_monitoring_slots set status=p_outcome,feedback=btrim(coalesce(p_feedback,'')),audio_url=p_audio,audio_path=p_audio_path,updated_at=now() where id=p_slot;
 if p_outcome='completed' then
 update public.pedagogical_notes set observations=btrim(p_feedback),updated_at=now() where booking_id=p_slot and student_id=s.student_id and author_id=s.monitor_id and service='interactive';
 if not found then insert into public.pedagogical_notes(student_id,author_id,service,booking_id,observations,improvements,next_steps) values(s.student_id,s.monitor_id,'interactive',p_slot,btrim(p_feedback),'','');end if;
 end if;
end;$$;
revoke all on function public.complete_individual_monitoring(uuid,text,text,text,text) from public,anon;
grant execute on function public.complete_individual_monitoring(uuid,text,text,text,text) to authenticated;

create function public.individual_monitoring_people() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.full_name)),'[]') from public.profiles p where auth.uid() is not null and exists(select 1 from public.individual_monitoring_slots s where (s.student_id=auth.uid() and s.monitor_id=p.id) or (s.monitor_id=auth.uid() and s.student_id=p.id) or (public.is_admin() and (s.student_id=p.id or s.monitor_id=p.id)));
$$;
revoke all on function public.individual_monitoring_people() from public,anon;
grant execute on function public.individual_monitoring_people() to authenticated;


CREATE OR REPLACE FUNCTION public.pedagogical_scopes(target_student uuid)
 RETURNS text[]
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid := auth.uid(); scopes text[] := array[]::text[];
begin
 if actor is null or actor=target_student or not exists(select 1 from public.profiles where id=target_student and role='student') then return scopes; end if;
 if public.is_admin() then return array['admin']; end if;
 if exists(select 1 from public.mentorship_enrollments e join public.mentor_profiles m on m.profile_id=e.mentor_id and m.is_enabled where e.student_id=target_student and e.mentor_id=actor and e.status='active') then scopes:=array_append(scopes,'mentorship'); end if;
 if exists(select 1 from public.corrector_profiles c where c.profile_id=actor and c.is_enabled) and (
   exists(select 1 from public.monitoring_availability_slots s where s.created_by=actor and s.booked_by=target_student and s.status='booked')
   or exists(select 1 from public.essay_assignments a join public.essays e on e.id=a.essay_id where a.corrector_id=actor and e.student_id=target_student and a.status in ('active','completed'))
 ) then scopes:=array_append(scopes,'essay'); end if;
 if exists(select 1 from public.accompaniment_monitor_profiles m join public.accompaniment_bookings b on b.monitor_id=m.profile_id where m.profile_id=actor and m.is_enabled and b.student_id=target_student and b.status<>'cancelled') then scopes:=array_append(scopes,'simulado'); end if;
 if exists(select 1 from public.private_teacher_profiles t join public.private_lesson_requests r on r.teacher_id=t.profile_id where t.profile_id=actor and t.is_enabled and r.student_id=target_student and r.status in ('pending','accepted','scheduled','completed')) then scopes:=array_append(scopes,'lesson'); end if;
 if exists(select 1 from public.interactive_monitor_profiles m where m.profile_id=actor and m.is_enabled) and (
   exists(select 1 from public.interactive_monitoring_questions q join public.interactive_monitoring_sessions s on s.id=q.session_id where q.student_id=target_student and s.created_by=actor and s.status<>'cancelled')
   or exists(select 1 from public.individual_monitoring_slots i where i.monitor_id=actor and i.student_id=target_student and i.status in ('booked','completed','no_show'))
   or exists(select 1 from public.student_general_questions q where q.student_id=target_student and q.answered_by=actor)
 ) then scopes:=array_append(scopes,'interactive'); end if;
 return scopes;
end; $function$
;
-- Share one exercise-list workflow between teachers and monitors, backed by the existing question bank.
alter table public.course_subjects add column bank_subject_id uuid references public.private_lesson_subjects(id);
create table public.exercise_lists(
 id uuid primary key default gen_random_uuid(),author_id uuid not null references public.profiles(id),
 subject_id uuid not null references public.private_lesson_subjects(id),title text not null check(length(btrim(title)) between 1 and 180),
 question_ids uuid[] not null check(cardinality(question_ids) between 1 and 200),
 created_at timestamptz default now()
);
create index exercise_lists_author_idx on public.exercise_lists(author_id,created_at desc);
create table public.exercise_list_assignments(
 list_id uuid not null references public.exercise_lists(id) on delete cascade,
 student_id uuid not null references public.profiles(id),
 exam_id uuid not null unique references public.qb_exams(id) on delete cascade,
 primary key(list_id,student_id)
);
alter table public.exercise_lists enable row level security;
alter table public.exercise_list_assignments enable row level security;
revoke all on public.exercise_lists,public.exercise_list_assignments from anon,authenticated;
grant select on public.exercise_lists,public.exercise_list_assignments to authenticated;
create policy exercise_list_read on public.exercise_lists for select to authenticated using(author_id=(select auth.uid()) or (select public.is_admin()));
create policy exercise_assignment_read on public.exercise_list_assignments for select to authenticated using(student_id=(select auth.uid()) or exists(select 1 from public.exercise_lists l where l.id=list_id));
create function public.exercise_subject_allowed(p_subject uuid) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and not partner_private.is_partner(auth.uid()) and (
 public.is_admin() or p_subject=any(public.qb_monitor_subject_scope()) or exists(
 select 1 from public.private_teacher_profiles t join public.private_lesson_teacher_subjects s on s.teacher_id=t.profile_id and s.is_active where t.profile_id=auth.uid() and t.is_enabled and s.subject_id=p_subject)
 or exists(select 1 from public.course_subjects s where s.bank_subject_id=p_subject and public.can_edit_course_subject(s.course_id,s.id)));
$$;
revoke all on function public.exercise_subject_allowed(uuid) from public,anon;
grant execute on function public.exercise_subject_allowed(uuid) to authenticated;
create function public.exercise_student_allowed(p_student uuid,p_subject uuid) returns boolean language sql stable security definer set search_path='' as $$
 select public.exercise_subject_allowed(p_subject) and not partner_private.is_partner(p_student) and exists(select 1 from public.profiles where id=p_student and role='student') and (
 public.is_admin() or exists(select 1 from public.private_lesson_requests r where r.teacher_id=auth.uid() and r.student_id=p_student and r.subject_id=p_subject and r.status in ('accepted','scheduled','completed'))
 or exists(select 1 from public.individual_monitoring_slots s where s.monitor_id=auth.uid() and s.student_id=p_student and s.subject_id=p_subject and s.status in ('booked','completed','no_show'))
 or exists(select 1 from public.interactive_monitoring_questions q join public.interactive_monitoring_sessions s on s.id=q.session_id where q.student_id=p_student and s.created_by=auth.uid() and s.subject_id=p_subject)
 or exists(select 1 from public.course_subjects s join public.course_enrollments e on e.course_id=s.course_id where s.bank_subject_id=p_subject and public.can_edit_course_subject(s.course_id,s.id) and e.student_id=p_student and e.status='active' and e.starts_at<=now() and (e.ends_at is null or e.ends_at>now())));
$$;
revoke all on function public.exercise_student_allowed(uuid,uuid) from public,anon;
grant execute on function public.exercise_student_allowed(uuid,uuid) to authenticated;
create function public.exercise_list_catalog(p_subject uuid default null,p_topic uuid default null,p_difficulty text default null,p_search text default null,p_offset integer default 0) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare subjects jsonb; qs jsonb:='[]'; ts jsonb:='[]'; students jsonb:='[]';
begin
 if not public.qb_staff() or not public.qb_access() then raise exception 'Acesso negado.';end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name) order by name),'[]') into subjects from public.private_lesson_subjects where is_active and public.exercise_subject_allowed(id);
 if p_subject is not null and public.exercise_subject_allowed(p_subject) then
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'subtopic',subtopic) order by name,subtopic),'[]') into ts from public.qb_topics where subject_id=p_subject;
 select coalesce(jsonb_agg(to_jsonb(x)),'[]') into qs from (select id,stem,difficulty,topic_id,exam_name,exam_year from public.qb_questions where subject_id=p_subject and status='published' and not annulled and (p_topic is null or topic_id=p_topic) and (p_difficulty is null or difficulty=p_difficulty) and (p_search is null or stem ilike '%'||left(p_search,100)||'%') order by created_at desc,id limit 60 offset greatest(0,coalesce(p_offset,0)))x;
 select coalesce(jsonb_agg(to_jsonb(x)),'[]') into students from (select id,full_name from public.profiles where role='student' and public.exercise_student_allowed(id,p_subject) order by full_name limit 500)x;
 end if;
 return jsonb_build_object('subjects',subjects,'questions',qs,'topics',ts,'students',students);
end;$$;
revoke all on function public.exercise_list_catalog(uuid,uuid,text,text,integer) from public,anon;
grant execute on function public.exercise_list_catalog(uuid,uuid,text,text,integer) to authenticated;
create function public.save_exercise_list(p_title text,p_subject uuid,p_ids uuid[]) returns uuid language plpgsql security definer set search_path='' as $$
declare r uuid;
begin
 if not public.exercise_subject_allowed(p_subject) or length(btrim(coalesce(p_title,''))) not between 1 and 180 or cardinality(p_ids) is null or cardinality(p_ids) not between 1 and 200 or (select count(*) from public.qb_questions where id=any(p_ids) and subject_id=p_subject and status='published' and not annulled)<>cardinality(p_ids) then raise exception 'Seleção inválida ou sem permissão.';end if;
 insert into public.exercise_lists(author_id,subject_id,title,question_ids) values(auth.uid(),p_subject,btrim(p_title),p_ids) returning id into r;return r;
end;$$;
revoke all on function public.save_exercise_list(text,uuid,uuid[]) from public,anon;
grant execute on function public.save_exercise_list(text,uuid,uuid[]) to authenticated;
create function public.assign_exercise_list(p_list uuid,p_students uuid[],p_due date default null) returns integer language plpgsql security definer set search_path='' as $$
declare l public.exercise_lists%rowtype; st uuid; e uuid; n integer:=0;
begin
 select * into l from public.exercise_lists where id=p_list for update;
 if auth.uid() is null or not found or (l.author_id<>auth.uid() and not public.is_admin()) or not public.exercise_subject_allowed(l.subject_id) or cardinality(p_students) is null or cardinality(p_students) not between 1 and 500 then raise exception 'Lista indisponível.';end if;
 if (select count(*) from public.qb_questions where id=any(l.question_ids) and status='published' and not annulled)<>cardinality(l.question_ids) then raise exception 'A lista possui questão indisponível.';end if;
 foreach st in array p_students loop
 if not public.exercise_student_allowed(st,l.subject_id) then raise exception 'Aluno fora do escopo.';end if;
 if not exists(select 1 from public.exercise_list_assignments where list_id=p_list and student_id=st) then
 insert into public.qb_exams(title,kind,question_ids,created_by,target_student,due_day) values(l.title,'assignment',l.question_ids,auth.uid(),st,p_due) returning id into e;
 insert into public.exercise_list_assignments(list_id,student_id,exam_id) values(p_list,st,e);n:=n+1;
 end if;
 end loop;return n;
end;$$;
revoke all on function public.assign_exercise_list(uuid,uuid[],date) from public,anon;
grant execute on function public.assign_exercise_list(uuid,uuid[],date) to authenticated;
create function public.exercise_list_results() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(x)),'[]') from (
 select l.id list_id,a.student_id,p.full_name,e.due_day,(select max(r.finished_at) from public.qb_runs r where r.exam_id=a.exam_id and r.user_id=a.student_id and r.status='finished') completed_at,
 (select r.result - 'answers' from public.qb_runs r where r.exam_id=a.exam_id and r.user_id=a.student_id and r.status='finished' order by r.finished_at desc limit 1) result
 from public.exercise_lists l join public.exercise_list_assignments a on a.list_id=l.id join public.profiles p on p.id=a.student_id join public.qb_exams e on e.id=a.exam_id
 where auth.uid() is not null and (l.author_id=auth.uid() or public.is_admin()) and public.exercise_student_allowed(a.student_id,l.subject_id) order by l.created_at desc limit 1000
 )x;
$$;
revoke all on function public.exercise_list_results() from public,anon;
grant execute on function public.exercise_list_results() to authenticated;
create function public.save_course_instructor_subject_scope(p_course uuid,p_instructor uuid,p_only boolean,p_subjects uuid[]) returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not public.is_admin() then raise exception 'Acesso negado.';end if;
 if not exists(select 1 from public.course_instructors where course_id=p_course and instructor_id=p_instructor and active) then raise exception 'Instrutor não associado.';end if;
 if cardinality(coalesce(p_subjects,array[]::uuid[]))<>(select count(*) from public.course_subjects where course_id=p_course and id=any(coalesce(p_subjects,array[]::uuid[]))) then raise exception 'Disciplina de outro curso.';end if;
 update public.course_instructors set subject_only=coalesce(p_only,false) where course_id=p_course and instructor_id=p_instructor;
 delete from public.course_subject_instructors where course_id=p_course and instructor_id=p_instructor;
 insert into public.course_subject_instructors(course_id,subject_id,instructor_id) select p_course,id,p_instructor from unnest(coalesce(p_subjects,array[]::uuid[])) id;
end;$$;
revoke all on function public.save_course_instructor_subject_scope(uuid,uuid,boolean,uuid[]) from public,anon;
grant execute on function public.save_course_instructor_subject_scope(uuid,uuid,boolean,uuid[]) to authenticated;
create function public.exercise_list_print(p_list uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare l public.exercise_lists%rowtype;
begin
 select * into l from public.exercise_lists where id=p_list;
 if auth.uid() is null or not found or (l.author_id<>auth.uid() and not public.is_admin()) or not public.exercise_subject_allowed(l.subject_id) then raise exception 'Acesso negado.';end if;
 return jsonb_build_object('title',l.title,'subject',(select name from public.private_lesson_subjects where id=l.subject_id),'questions',coalesce((select jsonb_agg(jsonb_build_object('id',q.id,'stem',q.stem,'options',q.options,'requires_image',q.requires_image,'media_path',q.media_path) order by i.ord) from unnest(l.question_ids) with ordinality i(id,ord) join public.qb_questions q on q.id=i.id where q.status='published' and not q.annulled),'[]'));
end;$$;
revoke all on function public.exercise_list_print(uuid) from public,anon;
grant execute on function public.exercise_list_print(uuid) to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('individual-monitoring-audio','individual-monitoring-audio',false,10485760,array['audio/mpeg','audio/mp4','audio/webm','audio/ogg','audio/wav','audio/x-wav','audio/aac','audio/x-m4a']) on conflict(id) do nothing;
create policy individual_audio_insert on storage.objects for insert to authenticated with check(bucket_id='individual-monitoring-audio' and exists(select 1 from public.individual_monitoring_slots s where s.id::text=split_part(name,'/',1) and s.monitor_id=(select auth.uid()) and s.status in ('booked','completed')));
create policy individual_audio_read on storage.objects for select to authenticated using(bucket_id='individual-monitoring-audio' and exists(select 1 from public.individual_monitoring_slots s where s.id::text=split_part(name,'/',1) and ((s.monitor_id=(select auth.uid())) or (s.student_id=(select auth.uid()) and s.audio_path=name) or (select public.is_admin()))));
create policy individual_audio_delete on storage.objects for delete to authenticated using(bucket_id='individual-monitoring-audio' and exists(select 1 from public.individual_monitoring_slots s where s.id::text=split_part(name,'/',1) and s.monitor_id=(select auth.uid()) and coalesce(s.audio_path,'')<>name));
create function public.notify_individual_monitoring_change() returns trigger language plpgsql security definer set search_path='' as $$
declare title text; msg text;
begin
 if new.status=old.status or new.student_id is null then return new;end if;
 title:=case new.status when 'booked' then 'Monitoria individual confirmada' when 'cancelled' then 'Monitoria individual cancelada' when 'completed' then 'Devolutiva de monitoria disponível' when 'no_show' then 'Registro de ausência na monitoria' else null end;
 if title is null then return new;end if;
 msg:=title||'. Horário: '||to_char(new.starts_at at time zone 'America/Recife','DD/MM/YYYY HH24:MI')||'.';
 perform public.enqueue_notification(new.student_id,'individual:'||new.id||':'||new.status,'professional_appointment',title,msg,'/student/monitoria-individual');
 perform public.enqueue_notification(new.monitor_id,'individual:'||new.id||':'||new.status,'professional_appointment',title,msg,'/monitoria-interativa/individual');
 return new;
end;$$;
revoke all on function public.notify_individual_monitoring_change() from public,anon,authenticated;
create trigger individual_monitor_notice after update of status on public.individual_monitoring_slots for each row execute function public.notify_individual_monitoring_change();
create function public.enqueue_individual_monitoring_reminders() returns integer language plpgsql security definer set search_path='' as $$
declare r record;n integer:=0;
begin
 for r in select * from public.individual_monitoring_slots where status='booked' and starts_at>now() and starts_at<=now()+interval '24 hours' loop
 perform public.enqueue_notification(r.student_id,'individual:reminder:'||r.id,'appointment_reminder','Lembrete de monitoria individual','Sua monitoria está agendada para '||to_char(r.starts_at at time zone 'America/Recife','DD/MM/YYYY HH24:MI'),'/student/monitoria-individual',r.starts_at);
 perform public.enqueue_notification(r.monitor_id,'individual:reminder:'||r.id,'professional_appointment','Lembrete de monitoria individual','Seu atendimento está agendado para '||to_char(r.starts_at at time zone 'America/Recife','DD/MM/YYYY HH24:MI'),'/monitoria-interativa/individual',r.starts_at);n:=n+1;
 end loop;return n;
end;$$;
revoke all on function public.enqueue_individual_monitoring_reminders() from public,anon,authenticated;
grant execute on function public.enqueue_individual_monitoring_reminders() to service_role;
