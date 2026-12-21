begin;

alter table public.support_tickets
  add column if not exists whatsapp_phone_number_id text,
  add column if not exists whatsapp_last_inbound_at timestamptz;

alter table public.support_ticket_entries
  add column if not exists whatsapp_message_id text unique,
  add column if not exists whatsapp_request_id uuid unique,
  add column if not exists whatsapp_origin text check(whatsapp_origin in ('cloud','app')),
  add column if not exists whatsapp_status text check(whatsapp_status in ('pending','accepted','sent','delivered','read','failed','unknown')),
  add column if not exists whatsapp_status_at timestamptz,
  add column if not exists whatsapp_error_code text,
  add column if not exists whatsapp_media_id text,
  add column if not exists whatsapp_media_type text,
  add column if not exists whatsapp_media_filename text;

create index if not exists support_whatsapp_contact_idx
  on public.support_tickets(contact_phone, whatsapp_phone_number_id, updated_at desc)
  where source='whatsapp';

create table if not exists public.support_whatsapp_activity (
  singleton boolean primary key default true check(singleton),
  last_webhook_at timestamptz,
  last_message_at timestamptz,
  last_status_at timestamptz
);
insert into public.support_whatsapp_activity(singleton) values(true) on conflict do nothing;
alter table public.support_whatsapp_activity enable row level security;
revoke all on public.support_whatsapp_activity from public,anon,authenticated;
grant select on public.support_whatsapp_activity to authenticated;
grant select,update on public.support_whatsapp_activity to service_role;
drop policy if exists support_whatsapp_activity_admin on public.support_whatsapp_activity;
create policy support_whatsapp_activity_admin on public.support_whatsapp_activity for select to authenticated using(public.support_is_admin());

-- This function is callable only by the server after signature/account validation.
create or replace function public.support_whatsapp_ingest(
  target_phone_id text, target_contact text, target_name text, target_department text,
  target_message_id text, target_body text, target_sent_at timestamptz,
  target_media_id text, target_media_type text, target_filename text, target_echo boolean
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  t public.support_tickets%rowtype;
  found_entry uuid;
  ticket_id uuid;
  sent_at timestamptz := least(coalesce(target_sent_at,now()),now());
  safe_name text := coalesce(nullif(left(btrim(target_name),120),''),target_contact);
begin
  if target_phone_id is null or target_phone_id !~ '^[0-9]{5,30}$' or target_contact is null
     or target_contact !~ '^[1-9][0-9]{9,14}$' or target_message_id is null
     or length(target_message_id) not between 1 and 256
     or target_body is null or length(btrim(target_body)) not between 1 and 5000
     or target_echo is null or target_department not in ('commercial','student_support','finance','pedagogy','administrative') then
     raise exception 'Evento WhatsApp inválido.';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('whatsapp:'||target_phone_id||':'||target_contact,0));
  select id into found_entry from public.support_ticket_entries where whatsapp_message_id=target_message_id;
  if found then return found_entry; end if;

  select * into t from public.support_tickets
    where source='whatsapp' and contact_phone=target_contact
      and (whatsapp_phone_number_id=target_phone_id or whatsapp_phone_number_id is null)
      and status<>'resolved'
    order by (whatsapp_phone_number_id is not null) desc,updated_at desc,id desc limit 1 for update;
  if not found then
    insert into public.support_tickets(department,source,contact_name,contact_phone,title,whatsapp_phone_number_id,whatsapp_last_inbound_at)
      values(coalesce(target_department,'administrative'),'whatsapp',safe_name,target_contact,
        left('WhatsApp · '||safe_name,150),target_phone_id,case when not target_echo then sent_at else null end)
      returning id into ticket_id;
  else
    ticket_id := t.id;
    update public.support_tickets set whatsapp_phone_number_id=target_phone_id,
      contact_name=case when target_name is not null and btrim(target_name)<>'' then safe_name else t.contact_name end,
      whatsapp_last_inbound_at=case when target_echo then t.whatsapp_last_inbound_at else greatest(t.whatsapp_last_inbound_at,sent_at) end,
      status=case when not target_echo and t.status='waiting' then 'in_progress' else t.status end,
      updated_at=now()
      where id=t.id;
    -- A menu choice may move an unclaimed triage ticket. Never interrupt an assigned conversation.
    if not target_echo and t.department='administrative' and t.assigned_to is null and target_department<>'administrative' then
      update public.support_tickets set department=target_department where id=t.id;
    end if;
  end if;
  insert into public.support_ticket_entries(ticket_id,kind,body,created_at,whatsapp_message_id,whatsapp_origin,whatsapp_status,whatsapp_status_at,whatsapp_media_id,whatsapp_media_type,whatsapp_media_filename)
    values(ticket_id,case when target_echo then 'external_out' else 'external_in' end,left(btrim(target_body),5000),sent_at,target_message_id,
      case when target_echo then 'app' else 'cloud' end,case when target_echo then 'sent' else 'delivered' end,sent_at,
      nullif(left(target_media_id,128),''),nullif(left(target_media_type,100),''),nullif(left(target_filename,180),''))
    on conflict(whatsapp_message_id) do nothing returning id into found_entry;
  if found_entry is null then select id into found_entry from public.support_ticket_entries where whatsapp_message_id=target_message_id; end if;
  return found_entry;
end $$;

-- Actor identity comes from the authenticated server session, never from the browser.
-- Reserve an outbox row before making the external request. Duplicate submissions cannot resend.
create or replace function public.support_whatsapp_prepare_send(
  target_actor uuid,target_ticket uuid,target_phone_id text,target_request uuid,target_body text,target_template boolean
) returns table(entry_id uuid,contact text)
language plpgsql security definer set search_path='' as $$
declare t public.support_tickets%rowtype; new_entry uuid; admin boolean;
begin
  if target_actor is null or target_ticket is null or target_request is null
     or target_body is null or length(btrim(target_body)) not between 1 and 5000 or target_template is null then
    raise exception 'Mensagem inválida.';
  end if;
  select * into t from public.support_tickets where id=target_ticket for update;
  if not found or t.source<>'whatsapp' or t.status='resolved'
      or target_phone_id is null or target_phone_id !~ '^[0-9]{5,30}$'
      or (t.whatsapp_phone_number_id is distinct from target_phone_id and not (target_template and t.whatsapp_phone_number_id is null))
      or t.contact_phone is null then
    raise exception 'Atendimento WhatsApp indisponível. Aguarde uma mensagem recebida pela API.';
  end if;
  select exists(select 1 from public.profiles where id=target_actor and role='admin') into admin;
  if not admin and not (t.assigned_to is not distinct from target_actor and exists(
      select 1 from public.support_agent_departments where profile_id=target_actor and department=t.department)) then
    raise exception 'Assuma o atendimento antes de responder.';
  end if;
  if not target_template and (t.whatsapp_last_inbound_at is null or t.whatsapp_last_inbound_at <= now()-interval '24 hours') then
    raise exception 'Janela de 24 horas encerrada. Aguarde uma nova mensagem ou use um modelo aprovado.';
  end if;
  insert into public.support_ticket_entries(ticket_id,actor_id,kind,body,whatsapp_request_id,whatsapp_origin,whatsapp_status,whatsapp_status_at)
    values(t.id,target_actor,'external_out',btrim(target_body),target_request,'cloud','pending',now())
    on conflict(whatsapp_request_id) do nothing returning id into new_entry;
  if new_entry is null then raise exception 'Esta solicitação já foi registrada. Consulte o histórico antes de reenviar.'; end if;
  update public.support_tickets set updated_at=now(),whatsapp_phone_number_id=target_phone_id where id=t.id;
  return query select new_entry,t.contact_phone;
end $$;

-- API acknowledgement and signed delivery webhooks can arrive in either order.
create or replace function public.support_whatsapp_update_delivery(
  target_phone_id text,target_entry uuid,target_message_id text,target_status text,target_at timestamptz,
  target_error text,target_media_id text,target_media_type text,target_filename text
) returns boolean language plpgsql security definer set search_path='' as $$
declare e public.support_ticket_entries%rowtype; current_rank integer; next_rank integer;
begin
  if target_status not in ('accepted','sent','delivered','read','failed','unknown') then return false; end if;
  select x.* into e from public.support_ticket_entries x join public.support_tickets t on t.id=x.ticket_id
   where t.whatsapp_phone_number_id=target_phone_id and x.kind='external_out' and x.whatsapp_origin='cloud'
     and ((target_entry is not null and x.id=target_entry) or (target_message_id is not null and x.whatsapp_message_id=target_message_id))
   order by (x.id=target_entry) desc nulls last limit 1 for update of x;
  if not found then return false; end if;
  if e.whatsapp_message_id is not null and target_message_id is not null and e.whatsapp_message_id<>target_message_id then return false; end if;
  current_rank := case e.whatsapp_status when 'read' then 5 when 'delivered' then 4 when 'sent' then 3 when 'accepted' then 2 when 'failed' then 2 when 'unknown' then 1 else 0 end;
  next_rank := case target_status when 'read' then 5 when 'delivered' then 4 when 'sent' then 3 when 'accepted' then 2 when 'failed' then 2 else 1 end;
  -- A failure may replace accepted/sent, but never an already delivered/read message.
  if (target_status='failed' and current_rank<=3) or
     (next_rank>current_rank and not (e.whatsapp_status='failed' and target_status='accepted')) then
    update public.support_ticket_entries set whatsapp_status=target_status,whatsapp_status_at=coalesce(target_at,now()),
      whatsapp_error_code=case when target_status in ('failed','unknown') then left(target_error,80) else null end where id=e.id;
  end if;
  update public.support_ticket_entries set whatsapp_message_id=coalesce(whatsapp_message_id,nullif(target_message_id,'')),
    whatsapp_media_id=coalesce(whatsapp_media_id,nullif(left(target_media_id,128),'')),
    whatsapp_media_type=coalesce(whatsapp_media_type,nullif(left(target_media_type,100),'')),
    whatsapp_media_filename=coalesce(whatsapp_media_filename,nullif(left(target_filename,180),'')) where id=e.id;
  return true;
end $$;

revoke all on function public.support_whatsapp_ingest(text,text,text,text,text,text,timestamptz,text,text,text,boolean),
 public.support_whatsapp_prepare_send(uuid,uuid,text,uuid,text,boolean),
 public.support_whatsapp_update_delivery(text,uuid,text,text,timestamptz,text,text,text,text)
 from public,anon,authenticated;
grant execute on function public.support_whatsapp_ingest(text,text,text,text,text,text,timestamptz,text,text,text,boolean),
 public.support_whatsapp_prepare_send(uuid,uuid,text,uuid,text,boolean),
 public.support_whatsapp_update_delivery(text,uuid,text,text,timestamptz,text,text,text,text) to service_role;

notify pgrst,'reload schema';
commit;
