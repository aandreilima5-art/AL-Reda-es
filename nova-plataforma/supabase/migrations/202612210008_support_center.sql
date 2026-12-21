begin;

create table if not exists public.support_settings (
  singleton boolean primary key default true check(singleton),
  whatsapp_number text not null check(whatsapp_number ~ '^55[1-9][0-9][0-9]{8,9}$'),
  business_hours text not null default '' check(length(business_hours)<=180),
  updated_at timestamptz not null default now()
);
insert into public.support_settings(singleton,whatsapp_number) values(true,'5581993098893') on conflict(singleton) do nothing;

create table if not exists public.support_agent_departments (
  profile_id uuid not null references public.profiles(id) on delete cascade,
  department text not null check(department in ('commercial','student_support','finance','pedagogy','administrative')),
  created_at timestamptz not null default now(),
  primary key(profile_id,department)
);

create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  protocol bigint generated always as identity unique,
  requester_id uuid references public.profiles(id) on delete set null,
  department text not null check(department in ('commercial','student_support','finance','pedagogy','administrative')),
  source text not null check(source in ('platform','whatsapp')),
  contact_name text not null check(length(btrim(contact_name)) between 1 and 120),
  contact_phone text check(contact_phone is null or contact_phone ~ '^[1-9][0-9]{9,14}$'),
  title text not null check(length(btrim(title)) between 3 and 150),
  status text not null default 'open' check(status in ('open','in_progress','waiting','resolved')),
  assigned_to uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index if not exists support_tickets_requester_idx on public.support_tickets(requester_id,updated_at desc);
create index if not exists support_tickets_queue_idx on public.support_tickets(department,status,updated_at desc);
create index if not exists support_tickets_assignee_idx on public.support_tickets(assigned_to,updated_at desc);

create table if not exists public.support_ticket_entries (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null,
  kind text not null check(kind in ('request','reply','internal','external_in','external_out','event')),
  body text not null check(length(btrim(body)) between 1 and 5000),
  created_at timestamptz not null default now()
);
create index if not exists support_ticket_entries_ticket_idx on public.support_ticket_entries(ticket_id,created_at,id);

alter table public.support_settings enable row level security;
alter table public.support_agent_departments enable row level security;
alter table public.support_tickets enable row level security;
alter table public.support_ticket_entries enable row level security;
revoke all on table public.support_settings,public.support_agent_departments,public.support_tickets,public.support_ticket_entries from public,anon,authenticated;
grant select on public.support_settings to anon,authenticated;
grant select on public.support_agent_departments,public.support_tickets,public.support_ticket_entries to authenticated;

create or replace function public.support_is_admin()
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.profiles where id=auth.uid() and role='admin');
$$;
create or replace function public.support_can_sector(target_department text)
returns boolean language sql stable security definer set search_path='' as $$
  select public.support_is_admin() or exists(select 1 from public.support_agent_departments where profile_id=auth.uid() and department=target_department);
$$;
create or replace function public.support_can_manage_ticket(target_ticket uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.support_tickets t where t.id=target_ticket and
    (public.support_is_admin() or (public.support_can_sector(t.department) and (t.assigned_to is null or t.assigned_to=auth.uid()))));
$$;
create or replace function public.support_is_requester(target_ticket uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.support_tickets t where t.id=target_ticket and t.requester_id=auth.uid() and t.source='platform');
$$;

drop policy if exists support_public_settings on public.support_settings;
create policy support_public_settings on public.support_settings for select to anon,authenticated using(true);
drop policy if exists support_agent_read on public.support_agent_departments;
create policy support_agent_read on public.support_agent_departments for select to authenticated using(profile_id=auth.uid() or public.support_is_admin());
drop policy if exists support_ticket_read on public.support_tickets;
create policy support_ticket_read on public.support_tickets for select to authenticated using(public.support_is_requester(id) or public.support_can_manage_ticket(id));
drop policy if exists support_entry_read on public.support_ticket_entries;
create policy support_entry_read on public.support_ticket_entries for select to authenticated using(
 public.support_can_manage_ticket(ticket_id) or (kind in ('request','reply') and public.support_is_requester(ticket_id)));

create or replace function public.support_save_settings(target_number text,target_hours text)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.support_is_admin() then raise exception 'Apenas administradores podem configurar o atendimento.'; end if;
 if target_number is null or target_number !~ '^55[1-9][0-9][0-9]{8,9}$' or length(coalesce(target_hours,''))>180 then raise exception 'Informe um número comercial válido.'; end if;
 update public.support_settings set whatsapp_number=target_number,business_hours=btrim(coalesce(target_hours,'')),updated_at=now() where singleton;
end $$;

create or replace function public.support_set_agent(target_profile uuid,target_department text,enabled boolean)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.support_is_admin() then raise exception 'Acesso restrito à administração.'; end if;
 if enabled is null or target_department is null or target_department not in ('commercial','student_support','finance','pedagogy','administrative')
     or not exists(select 1 from public.profiles where id=target_profile) then raise exception 'Colaborador ou setor inválido.'; end if;
 if enabled then
   insert into public.support_agent_departments(profile_id,department) values(target_profile,target_department) on conflict do nothing;
 else
   delete from public.support_agent_departments where profile_id=target_profile and department=target_department;
   -- Return active assignments to the sector queue on revocation.
   with released as (
     update public.support_tickets set assigned_to=null,status='open',resolved_at=null,updated_at=now()
      where assigned_to=target_profile and department=target_department and status<>'resolved' returning id
   ) insert into public.support_ticket_entries(ticket_id,actor_id,kind,body)
     select id,auth.uid(),'event','Responsável removido do setor; atendimento devolvido à fila.' from released;
 end if;
end $$;

create or replace function public.support_create_ticket(
 target_department text,target_title text,target_body text,target_source text default 'platform',
 target_contact_name text default null,target_contact_phone text default null
) returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); new_id uuid; customer_name text;
begin
 if actor is null then raise exception 'Entre na sua conta.'; end if;
 if target_department is null or target_department not in ('commercial','student_support','finance','pedagogy','administrative')
   or target_title is null or length(btrim(target_title)) not between 3 and 150
   or target_body is null or length(btrim(target_body)) not between 1 and 5000 then raise exception 'Confira o setor, assunto e mensagem.'; end if;
 if target_source='platform' then
   select coalesce(nullif(btrim(full_name),''),'Usuário da plataforma') into customer_name from public.profiles where id=actor;
   if customer_name is null then raise exception 'Perfil não encontrado.'; end if;
   insert into public.support_tickets(requester_id,department,source,contact_name,title)
     values(actor,target_department,'platform',left(customer_name,120),btrim(target_title)) returning id into new_id;
   insert into public.support_ticket_entries(ticket_id,actor_id,kind,body) values(new_id,actor,'request',btrim(target_body));
 elsif target_source='whatsapp' then
   if not public.support_can_sector(target_department) then raise exception 'Sem acesso a este setor.'; end if;
   if target_contact_name is null or length(btrim(target_contact_name)) not between 1 and 120
     or target_contact_phone is null or target_contact_phone !~ '^[1-9][0-9]{9,14}$' then raise exception 'Informe o nome e o telefone do contato.'; end if;
   insert into public.support_tickets(department,source,contact_name,contact_phone,title)
     values(target_department,'whatsapp',btrim(target_contact_name),target_contact_phone,btrim(target_title)) returning id into new_id;
   insert into public.support_ticket_entries(ticket_id,actor_id,kind,body) values(new_id,actor,'external_in',btrim(target_body));
 else raise exception 'Origem inválida.'; end if;
 return new_id;
end $$;

create or replace function public.support_update_ticket(target_ticket uuid,target_department text,target_assignee uuid,target_status text)
returns void language plpgsql security definer set search_path='' as $$
declare t public.support_tickets%rowtype; admin boolean:=public.support_is_admin(); actor uuid:=auth.uid();
begin
 if actor is null then raise exception 'Entre na sua conta.'; end if;
 select * into t from public.support_tickets where id=target_ticket for update;
 if not found or not public.support_can_manage_ticket(target_ticket) then raise exception 'Atendimento indisponível.'; end if;
 if target_department is null or target_department not in ('commercial','student_support','finance','pedagogy','administrative')
    or target_status is null or target_status not in ('open','in_progress','waiting','resolved') then raise exception 'Setor ou situação inválidos.'; end if;
 if not admin and (target_department<>t.department or (target_assignee is distinct from actor and target_assignee is not null)
     or (t.assigned_to is null and target_assignee is distinct from actor) or (target_assignee is null and target_status<>'open')) then
     raise exception 'Assuma o atendimento para continuar; transferências cabem à administração.';
 end if;
 if target_assignee is not null and not exists(select 1 from public.profiles p where p.id=target_assignee and
      (p.role='admin' or exists(select 1 from public.support_agent_departments a where a.profile_id=p.id and a.department=target_department))) then
      raise exception 'O responsável precisa ter acesso ao setor.';
 end if;
 if target_status in ('in_progress','waiting','resolved') and target_assignee is null then raise exception 'Selecione um responsável primeiro.'; end if;
 update public.support_tickets set department=target_department,assigned_to=target_assignee,status=target_status,
     resolved_at=case when target_status='resolved' then coalesce(t.resolved_at,now()) else null end,updated_at=now() where id=t.id;
 if t.department<>target_department or t.assigned_to is distinct from target_assignee or t.status<>target_status then
   insert into public.support_ticket_entries(ticket_id,actor_id,kind,body) values(t.id,actor,'event',
     'Setor: '||case target_department when 'commercial' then 'Comercial' when 'student_support' then 'Suporte ao aluno' when 'finance' then 'Financeiro' when 'pedagogy' then 'Coordenação pedagógica' else 'Administrativo' end||
     ' · Situação: '||case target_status when 'open' then 'Na fila' when 'in_progress' then 'Em atendimento' when 'waiting' then 'Aguardando' else 'Concluído' end||
     case when target_assignee is null then ' · Sem responsável' else ' · Responsável: '||coalesce((select nullif(full_name,'') from public.profiles where id=target_assignee),'Colaborador') end);
 end if;
end $$;

create or replace function public.support_add_entry(target_ticket uuid,target_kind text,target_body text)
returns void language plpgsql security definer set search_path='' as $$
declare t public.support_tickets%rowtype; actor uuid:=auth.uid();
begin
 if actor is null or target_body is null or length(btrim(target_body)) not between 1 and 5000 then raise exception 'Mensagem inválida.'; end if;
 select * into t from public.support_tickets where id=target_ticket for update;
 if not found then raise exception 'Atendimento indisponível.'; end if;
 if t.status='resolved' then raise exception 'Atendimento concluído. Abra outro chamado ou solicite a reabertura.'; end if;
 if public.support_is_requester(t.id) and target_kind='request' then
   insert into public.support_ticket_entries(ticket_id,actor_id,kind,body) values(t.id,actor,'request',btrim(target_body));
   update public.support_tickets set updated_at=now(),status=case when t.status='waiting' then 'in_progress' else t.status end where id=t.id;
 elsif public.support_can_manage_ticket(t.id) and (public.support_is_admin() or t.assigned_to=actor) and
   (target_kind='internal' or (t.source='platform' and target_kind='reply') or (t.source='whatsapp' and target_kind in ('external_in','external_out'))) then
   insert into public.support_ticket_entries(ticket_id,actor_id,kind,body) values(t.id,actor,target_kind,btrim(target_body));
   update public.support_tickets set updated_at=now() where id=t.id;
 else raise exception 'Sem permissão para registrar esta mensagem.'; end if;
end $$;

revoke all on function public.support_is_admin(),public.support_can_sector(text),public.support_can_manage_ticket(uuid),public.support_is_requester(uuid),
 public.support_save_settings(text,text),public.support_set_agent(uuid,text,boolean),public.support_create_ticket(text,text,text,text,text,text),
 public.support_update_ticket(uuid,text,uuid,text),public.support_add_entry(uuid,text,text)
 from public,anon,authenticated;
grant execute on function public.support_is_admin(),public.support_can_sector(text),public.support_can_manage_ticket(uuid),public.support_is_requester(uuid),
 public.support_save_settings(text,text),public.support_set_agent(uuid,text,boolean),public.support_create_ticket(text,text,text,text,text,text),
 public.support_update_ticket(uuid,text,uuid,text),public.support_add_entry(uuid,text,text)
 to authenticated;
commit;
