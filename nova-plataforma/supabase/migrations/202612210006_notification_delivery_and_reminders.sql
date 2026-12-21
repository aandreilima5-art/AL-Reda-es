begin;

alter table public.user_notifications
  add column if not exists event_key text,
  add column if not exists email_provider_id text,
  add column if not exists email_attempt_count integer not null default 0,
  add column if not exists email_claim_until timestamptz,
  add column if not exists email_last_attempt_at timestamptz,
  add column if not exists email_next_attempt_at timestamptz not null default now(),
  add column if not exists email_expires_at timestamptz,
  add column if not exists email_retryable boolean not null default false;
create unique index if not exists notification_event_per_user_idx on public.user_notifications(user_id,event_key);
create index if not exists notification_email_queue_idx on public.user_notifications(email_next_attempt_at,created_at)
  where email_status='pending' and event_key is not null;
insert into public.notification_preferences(notification_type,label,description) values
 ('weekly_topic','Tema da semana','Novos temas semanais publicados ou programados.'),
 ('payment_due','Vencimento de cobrança','Cobranças pendentes do Asaas: até três dias antes e no dia do vencimento.'),
 ('simulado_corrected','Simulado corrigido','Aviso quando o monitor finalizar a correção.'),
 ('question_answered','Dúvida respondida','Minhas dúvidas e monitoria interativa.'),
 ('appointment_reminder','Atendimentos agendados','Lembretes de monitoria de redação, simulado e mentoria.'),
 ('study_reminder','Metas da mentoria','Lembrete de metas com prazo próximo.'),
 ('interactive_digest','Monitorias interativas do dia','Resumo diário das sessões disponíveis, sem consumir créditos.')
on conflict (notification_type) do nothing;

create or replace function public.enqueue_notification(
  target_user uuid, target_event text, kind text, notice_title text, notice_body text, notice_href text,
  expires_at timestamptz default null
) returns uuid language plpgsql security definer set search_path='' as $$
declare result_id uuid; pref public.notification_preferences%rowtype;
begin
  if target_user is null or target_event is null or target_event='' then return null; end if;
  select * into pref from public.notification_preferences where notification_type=kind;
  if not found and kind <> 'email_test' then return null; end if;
  insert into public.user_notifications(user_id,event_key,notification_type,title,body,href,in_app_visible,email_status,email_expires_at)
  values(target_user,target_event,kind,notice_title,notice_body,notice_href,
    case when kind='email_test' then false else pref.in_app_enabled end,
    case when kind='email_test' or pref.email_enabled then 'pending' else 'disabled' end,expires_at)
  on conflict(user_id,event_key) do nothing returning id into result_id;
  if result_id is null then
    select id into result_id from public.user_notifications where user_id=target_user and event_key=target_event;
  end if;
  return result_id;
end $$;

create or replace function public.enqueue_course_notice(
  target_course uuid, target_event text, notice_title text, notice_body text
) returns integer language plpgsql security definer set search_path='' as $$
declare n integer;
begin
  insert into public.user_notifications(user_id,event_key,notification_type,title,body,href,in_app_visible,email_status)
  select distinct e.student_id,target_event,'course_publication',notice_title,notice_body,
    '/student/cursos/'||target_course,p.in_app_enabled,case when p.email_enabled then 'pending' else 'disabled' end
  from public.course_enrollments e cross join public.notification_preferences p
  where e.course_id=target_course and e.status='active' and e.starts_at<=now() and (e.ends_at is null or e.ends_at>now())
    and p.notification_type='course_publication'
  on conflict(user_id,event_key) do nothing;
  get diagnostics n=row_count;
  return n;
end $$;

alter table public.dashboard_content add column if not exists notice_revision uuid;
alter table public.dashboard_content add column if not exists notice_dispatched_at timestamptz;

create or replace function public.mark_dashboard_notice()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.published then
    if tg_op='INSERT' then
      new.notice_revision:=gen_random_uuid(); new.notice_dispatched_at:=null;
    elsif not old.published or (new.content_type='weekly_topic' and new.essay_prompt_id is distinct from old.essay_prompt_id) then
      new.notice_revision:=gen_random_uuid(); new.notice_dispatched_at:=null;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists dashboard_notice_revision on public.dashboard_content;
create trigger dashboard_notice_revision before insert or update of published,essay_prompt_id on public.dashboard_content
for each row execute function public.mark_dashboard_notice();

create or replace function public.enqueue_dashboard_notices(target_post uuid default null, include_existing boolean default false)
returns integer language plpgsql security definer set search_path='' as $$
declare d public.dashboard_content%rowtype; n integer; total integer:=0;
begin
  -- Only the administrator's explicit per-post action can enqueue a pre-migration publication.
  if include_existing and target_post is not null then
    update public.dashboard_content set notice_revision=gen_random_uuid()
      where id=target_post and notice_revision is null and published and starts_at<=now() and (ends_at is null or ends_at>now());
  end if;
  for d in select * from public.dashboard_content
    where published and starts_at<=now() and (ends_at is null or ends_at>now())
     and notice_revision is not null and notice_dispatched_at is null and (target_post is null or id=target_post)
    order by starts_at for update skip locked
  loop
    insert into public.user_notifications(user_id,event_key,notification_type,title,body,href,in_app_visible,email_status,email_expires_at)
    select u.id,'dashboard:'||d.notice_revision,p.notification_type,
      case when d.content_type='weekly_topic' then 'Tema da semana: '||d.title else d.title end,
      case when d.content_type='weekly_topic' then 'O novo tema semanal já está disponível. Confira a proposta e os materiais na plataforma.'
        else left(d.body,2500) end,
      case when d.content_type='weekly_topic' then '/student/redacoes' else '/student' end,
      p.in_app_enabled,case when p.email_enabled then 'pending' else 'disabled' end,d.ends_at
    from public.profiles u cross join public.notification_preferences p
    where u.role='student' and p.notification_type=case when d.content_type='weekly_topic' then 'weekly_topic' else 'admin_announcement' end
      and (d.course_id is null or exists(select 1 from public.course_enrollments e
        where e.student_id=u.id and e.course_id=d.course_id and e.status='active' and e.starts_at<=now() and (e.ends_at is null or e.ends_at>now())))
    on conflict(user_id,event_key) do nothing;
    get diagnostics n=row_count; total:=total+n;
    update public.dashboard_content set notice_dispatched_at=now() where id=d.id;
  end loop;
  return total;
end $$;

create or replace function public.enqueue_status_notification()
returns trigger language plpgsql security definer set search_path='' as $$
declare owner_id uuid;
begin
  if tg_op='UPDATE' then if new.status::text=old.status::text then return new; end if; end if;
  if tg_table_name='billing_payments' and new.status::text='paid' then
    perform public.enqueue_notification(new.student_id,'purchase:'||new.id,'purchase_confirmed','Pagamento confirmado!',
      'O pagamento de '||coalesce(new.product_title_snapshot,'seu pedido')||' foi confirmado. Consulte seu acesso e créditos na plataforma.','/student');
  elsif tg_table_name='essay_corrections' and new.status::text='completed' then
    select student_id into owner_id from public.essays where id=new.essay_id;
    perform public.enqueue_notification(owner_id,'essay:'||new.id,'essay_corrected','Sua redação foi corrigida!',
      'A correção já está disponível na plataforma.','/student/redacoes/'||new.essay_id);
  elsif tg_table_name='accompaniment_bookings' and new.status::text='completed' then
    perform public.enqueue_notification(new.student_id,'simulado:'||new.id,'simulado_corrected','Seu simulado foi corrigido!',
      'Confira o resultado e a devolutiva do monitor.','/student/acompanhamento');
  elsif tg_table_name='student_general_questions' and new.status::text='answered' then
    perform public.enqueue_notification(new.student_id,'question:general:'||new.id,'question_answered','Sua dúvida foi respondida!',
      'Confira a resposta em Minhas dúvidas.','/student/duvidas');
  elsif tg_table_name='interactive_monitoring_questions' and new.status::text='answered' then
    perform public.enqueue_notification(new.student_id,'question:interactive:'||new.id,'question_answered','Sua dúvida de monitoria foi respondida!',
      'Confira a resposta na monitoria interativa.','/student/monitoria-interativa');
  end if;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['billing_payments','essay_corrections','accompaniment_bookings','student_general_questions','interactive_monitoring_questions'] loop
    execute format('drop trigger if exists enqueue_status_notification on public.%I',t);
    execute format('create trigger enqueue_status_notification after insert or update of status on public.%I for each row execute function public.enqueue_status_notification()',t);
  end loop;
end $$;

create or replace function public.enqueue_scheduled_student_notices()
returns integer language plpgsql security definer set search_path='' as $$
declare r record; today date:=(now() at time zone 'America/Recife')::date; due date; phase text; deadline timestamptz; n integer:=0; digest text;
begin
  for r in
    select 'course' as source,e.id,e.student_id,e.ends_at,c.title
      from public.course_enrollments e join public.courses c on c.id=e.course_id where e.status='active' and e.starts_at<=now()
    union all
    select 'mentorship',e.id,e.student_id,e.ends_at,'Mentoria' from public.mentorship_enrollments e where e.status='active'
  loop
    due:=(r.ends_at at time zone 'America/Recife')::date;
    if r.ends_at>now() and due between today and today+3 then
      phase:=case when due=today then 'today' else 'soon' end;
      deadline:=case when due=today then r.ends_at else (due::timestamp at time zone 'America/Recife') end;
      perform public.enqueue_notification(r.student_id,'expiry:'||r.source||':'||r.id||':'||due||':'||phase,
        'plan_expiring',case when due=today then 'A vigência do seu plano termina hoje' else 'Seu plano está próximo do fim da vigência' end,
        r.title||': término previsto em '||to_char(due,'DD/MM/YYYY')||'. Confira as condições de renovação na plataforma.',
        '/student',deadline);
      n:=n+1;
    end if;
  end loop;
  for r in
    select 'writing' as source,s.id,s.booked_by as student_id,s.starts_at,'Monitoria de redação' as title
      from public.monitoring_availability_slots s where s.status='booked' and s.booked_by is not null and s.corrector_confirmed_at is not null
    union all
    select 'simulado',b.id,b.student_id,s.starts_at,'Correção de simulado'
      from public.accompaniment_bookings b join public.accompaniment_availability_slots s on s.id=b.slot_id where b.status='scheduled'
    union all
    select 'mentorship',s.id,e.student_id,s.scheduled_at,'Mentoria'
      from public.mentorship_sessions s join public.mentorship_enrollments e on e.id=s.enrollment_id where s.status='scheduled' and e.status='active'
  loop
    if r.starts_at>now() and (r.starts_at at time zone 'America/Recife')::date between today and today+1 then
      perform public.enqueue_notification(r.student_id,'appointment:'||r.source||':'||r.id||':'||extract(epoch from r.starts_at)::bigint,
        'appointment_reminder','Lembrete: '||r.title,
        'Seu atendimento está agendado para '||to_char(r.starts_at at time zone 'America/Recife','DD/MM/YYYY às HH24:MI')||'. Acesse o calendário para conferir.',
        '/student/calendario',r.starts_at);
      n:=n+1;
    end if;
  end loop;
  for r in select g.id,g.title,g.due_date,e.student_id from public.mentorship_goals g
    join public.mentorship_enrollments e on e.id=g.enrollment_id
    where e.status='active' and g.status in ('pending','in_progress') and g.due_date between today and today+1
  loop
    perform public.enqueue_notification(r.student_id,'goal:'||r.id||':'||r.due_date,'study_reminder','Meta da mentoria próxima do prazo',
      r.title||' — prazo: '||to_char(r.due_date,'DD/MM/YYYY')||'. Confira seu planejamento.','/student/mentoria',
      ((r.due_date+1)::timestamp at time zone 'America/Recife'));
    n:=n+1;
  end loop;
  select string_agg(to_char(starts_at at time zone 'America/Recife','HH24:MI')||' — '||title,E'\n' order by starts_at)
    into digest from public.interactive_monitoring_sessions
    where status='scheduled' and starts_at>now() and (starts_at at time zone 'America/Recife')::date=today;
  if digest is not null then
    insert into public.user_notifications(user_id,event_key,notification_type,title,body,href,in_app_visible,email_status,email_expires_at)
    select p.id,'interactive-digest:'||today,'interactive_digest','Monitorias interativas de hoje',
      left(digest,3000)||E'\n\nConfira horários e links na plataforma. Assistir não consome créditos.',
      '/student/monitoria-interativa',pref.in_app_enabled,
      case when pref.email_enabled then 'pending' else 'disabled' end,((today+1)::timestamp at time zone 'America/Recife')
    from public.profiles p cross join public.notification_preferences pref
    where p.role='student' and pref.notification_type='interactive_digest'
      and exists(select 1 from public.course_enrollments e where e.student_id=p.id and e.status='active' and e.starts_at<=now() and (e.ends_at is null or e.ends_at>now()))
    on conflict(user_id,event_key) do nothing;
  end if;
  return n;
end $$;

create or replace function public.claim_notification_email(target_event text default null,target_id uuid default null)
returns setof public.user_notifications language plpgsql security definer set search_path='' as $$
begin
  update public.user_notifications set email_status='disabled',email_error='Aviso expirado antes do envio.',email_claim_until=null,email_retryable=false
    where event_key is not null and email_status='pending' and email_expires_at<=now() and (email_claim_until is null or email_claim_until<=now());
  -- A crashed worker may have sent an email; never automatically replay beyond Resend's idempotency window.
  update public.user_notifications set email_status='failed',email_error='Envio inconclusivo. Confira o registro no Resend antes de reenviar.',email_claim_until=null,email_retryable=false
    where event_key is not null and email_status='pending' and email_claim_until<=now() and email_last_attempt_at<now()-interval '23 hours';
  return query
    with pick as (
      select id from public.user_notifications
      where event_key is not null and email_status='pending' and email_next_attempt_at<=now()
        and (email_claim_until is null or email_claim_until<=now()) and (email_expires_at is null or email_expires_at>now())
        and (target_event is null or event_key=target_event) and (target_id is null or id=target_id)
      order by created_at,id limit 1 for update skip locked
    )
    update public.user_notifications x set email_claim_until=now()+interval '2 minutes',
      email_last_attempt_at=now(),email_attempt_count=x.email_attempt_count+1
      from pick where x.id=pick.id returning x.*;
end $$;

revoke all on function public.enqueue_notification(uuid,text,text,text,text,text,timestamptz),
 public.enqueue_course_notice(uuid,text,text,text),public.enqueue_dashboard_notices(uuid,boolean),
 public.enqueue_scheduled_student_notices(),public.claim_notification_email(text,uuid),
 public.mark_dashboard_notice(),public.enqueue_status_notification() from public,anon,authenticated;
grant execute on function public.enqueue_notification(uuid,text,text,text,text,text,timestamptz),
 public.enqueue_course_notice(uuid,text,text,text),public.enqueue_dashboard_notices(uuid,boolean),
 public.enqueue_scheduled_student_notices(),public.claim_notification_email(text,uuid) to service_role;

commit;
