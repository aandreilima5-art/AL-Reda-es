-- Institutional workspaces. Existing correction and monitoring engines remain the source of truth.
begin;
create table public.partner_institutions (
 id uuid primary key default gen_random_uuid(), name text not null check(length(trim(name)) between 2 and 180),
 slug text not null unique check(slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'), kind text not null check(kind in ('school','mentorship','course','other')),
 active boolean not null default false, logo_url text not null default '', banner_url text not null default '', accent text not null default '#174638' check(accent ~ '^#[0-9A-Fa-f]{6}$'),
 welcome_title text not null default '', welcome_text text not null default '', contact_email text not null default '',
 contract_start date, contract_end date, billing_mode text not null default 'per_student' check(billing_mode in ('per_student','fixed','usage','individual')),
 minimum_students int not null default 0 check(minimum_students>=0), maximum_students int check(maximum_students is null or maximum_students>=minimum_students),
 fixed_monthly numeric(12,2) not null default 0 check(fixed_monthly>=0), coordination_fee numeric(12,2) not null default 0 check(coordination_fee>=0),
 credit_mode text not null default 'individual' check(credit_mode in ('individual','pool')),
 pool_essay_credits int not null default 0 check(pool_essay_credits between 0 and 100000),
 pool_monitoring_credits int not null default 0 check(pool_monitoring_credits between 0 and pool_essay_credits),
 auto_release boolean not null default false,
 due_day int not null default 5 check(due_day between 1 and 28), contract_reference text not null default '', internal_notes text not null default '',
 share_feedback boolean not null default true, allow_partner_themes boolean not null default false, created_at timestamptz not null default now(),
 check(contract_end is null or contract_start is null or contract_end>=contract_start)
);
create table public.partner_plans (
 id uuid primary key default gen_random_uuid(), institution_id uuid not null references public.partner_institutions(id),
 name text not null check(length(trim(name)) between 1 and 120), description text not null default '', price numeric(12,2) not null check(price>=0),
 essay_credits int not null check(essay_credits between 0 and 500), monitoring_credits int not null check(monitoring_credits between 0 and essay_credits),
 active boolean not null default true, unique(institution_id,id)
);
create table public.partner_classes (
 id uuid primary key default gen_random_uuid(), institution_id uuid not null references public.partner_institutions(id),
 name text not null check(length(trim(name)) between 1 and 120), period text not null default '', shift text not null default '',
 active boolean not null default true, unique(institution_id,id)
);
create table public.partner_members (
 user_id uuid primary key references public.profiles(id) on delete restrict, institution_id uuid not null references public.partner_institutions(id),
 role text not null check(role in ('student','teacher','manager')), active boolean not null default true,
 class_id uuid, plan_id uuid, created_at timestamptz not null default now(),
 unique(institution_id,user_id),
 foreign key(institution_id,class_id) references public.partner_classes(institution_id,id),
 foreign key(institution_id,plan_id) references public.partner_plans(institution_id,id),
 check((role='student' and class_id is not null and plan_id is not null) or (role<>'student' and class_id is null and plan_id is null))
);
create index partner_members_scope_idx on public.partner_members(institution_id,role,active,class_id);
create table public.partner_class_teachers (
 institution_id uuid not null, class_id uuid not null, teacher_id uuid not null,
 primary key(class_id,teacher_id),
 foreign key(institution_id,class_id) references public.partner_classes(institution_id,id),
 foreign key(institution_id,teacher_id) references public.partner_members(institution_id,user_id)
);
create table public.partner_themes (
 id uuid primary key default gen_random_uuid(), institution_id uuid not null references public.partner_institutions(id), class_id uuid,
 title text not null check(length(trim(title)) between 3 and 160), kind text not null default 'theme' check(kind in ('theme','simulation')), description text not null default '', due_date date, active boolean not null default true,
 created_at timestamptz not null default now(), foreign key(institution_id,class_id) references public.partner_classes(institution_id,id)
);
create table public.partner_invites (
 token uuid primary key default gen_random_uuid(), institution_id uuid not null references public.partner_institutions(id),
 email text not null check(length(email) between 3 and 254), role text not null check(role in ('student','teacher','manager')),
 class_id uuid, plan_id uuid, expires_at timestamptz not null default now()+interval '14 days',
 redeemed_at timestamptz, redeemed_by uuid references public.profiles(id), revoked boolean not null default false,
 created_at timestamptz not null default now(),
 foreign key(institution_id,class_id) references public.partner_classes(institution_id,id),
 foreign key(institution_id,plan_id) references public.partner_plans(institution_id,id),
 check((role='student' and class_id is not null and plan_id is not null) or (role<>'student' and class_id is null and plan_id is null))
);
alter table public.essays add column partner_theme_id uuid references public.partner_themes(id);
create index partner_essays_theme_idx on public.essays(partner_theme_id) where partner_theme_id is not null;
create table public.partner_credit_cycles (
 institution_id uuid not null, student_id uuid not null, period date not null check(extract(day from period)=1),
 plan_name text not null, essay_credits int not null, monitoring_credits int not null, price numeric(12,2) not null,
 created_at timestamptz not null default now(), primary key(student_id,period),
 foreign key(institution_id,student_id) references public.partner_members(institution_id,user_id)
);
create table public.partner_pool_allocations (
 id uuid primary key, institution_id uuid not null, student_id uuid not null, period date not null check(extract(day from period)=1),
 essay_credits int not null check(essay_credits between 0 and 500),
 monitoring_credits int not null check(monitoring_credits between 0 and essay_credits),
 created_at timestamptz not null default now(),
 foreign key(institution_id,student_id) references public.partner_members(institution_id,user_id)
);
create index partner_pool_period_idx on public.partner_pool_allocations(institution_id,period);
create table public.partner_invoices (
 id uuid primary key default gen_random_uuid(), institution_id uuid not null references public.partner_institutions(id),
 period date not null check(extract(day from period)=1), amount numeric(12,2) not null check(amount>=0),
 status text not null default 'open' check(status in ('open','paid','cancelled')), due_date date not null, paid_at date, notes text not null default '',
 unique(institution_id,period)
);
-- Private service-role tables. The only direct authenticated read is the user's own membership.
do $$ declare t text; begin
 foreach t in array array['partner_institutions','partner_plans','partner_classes','partner_members','partner_class_teachers','partner_themes','partner_invites','partner_credit_cycles','partner_pool_allocations','partner_invoices'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated',t);
  execute format('grant all on public.%I to service_role',t);
 end loop;
end $$;
grant select on public.partner_members to authenticated;
-- The production schema explicitly revoked service_role from these legacy tables.
-- Dashboard reads run only from the authorized server; no browser role is added.
grant select on public.essays,public.essay_corrections,public.essay_monitoring_feedback,
 public.essay_credit_transactions,public.monitoring_wallet_transactions to service_role;
create policy partner_member_self on public.partner_members for select to authenticated using(user_id=(select auth.uid()));
-- Reject linking existing consumer accounts; membership is a permanent tenant boundary.
create function public.partner_link_member(p_user uuid,p_institution uuid,p_role text,p_class uuid,p_plan uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user::text,3));
 if not exists(select 1 from public.profiles where id=p_user and role='account' for update) then raise exception 'Vincule uma conta nova, sem acesso aos cursos normais.'; end if;
 if exists(select 1 from public.course_enrollments where student_id=p_user)
 or exists(select 1 from public.billing_payments where student_id=p_user)
 or exists(select 1 from public.billing_subscriptions where student_id=p_user)
 or exists(select 1 from public.essays where student_id=p_user)
 or exists(select 1 from public.essay_credit_transactions where student_id=p_user)
 or exists(select 1 from public.monitoring_wallet_transactions where student_id=p_user)
 or exists(select 1 from public.monitoring_credit_transactions where student_id=p_user)
 or exists(select 1 from public.mentorship_enrollments where student_id=p_user)
 or exists(select 1 from public.mentorship_credit_transactions where student_id=p_user)
 or exists(select 1 from public.accompaniment_wallet_transactions where student_id=p_user)
 or exists(select 1 from public.private_lesson_wallet_transactions where student_id=p_user)
 or exists(select 1 from public.interactive_monitoring_wallet_transactions where student_id=p_user)
 or exists(select 1 from public.corrector_profiles where profile_id=p_user and is_enabled)
 or exists(select 1 from public.mentor_profiles where profile_id=p_user and is_enabled)
 or exists(select 1 from public.private_teacher_profiles where profile_id=p_user and is_enabled)
 or exists(select 1 from public.interactive_monitor_profiles where profile_id=p_user and is_enabled)
 or exists(select 1 from public.accompaniment_monitor_profiles where profile_id=p_user and is_enabled)
 or exists(select 1 from public.course_instructors where instructor_id=p_user and active)
 then raise exception 'Esta conta possui histórico ou acesso profissional. Use uma conta institucional exclusiva.'; end if;
 perform 1 from public.partner_institutions where id=p_institution for update;
 if not found then raise exception 'Instituição não encontrada.'; end if;
 if p_role='student' and exists(select 1 from public.partner_institutions i where i.id=p_institution and i.maximum_students is not null and i.maximum_students<=(select count(*) from public.partner_members m where m.institution_id=i.id and m.role='student' and m.active)) then raise exception 'Limite de alunos atingido.'; end if;
 insert into public.partner_members(user_id,institution_id,role,class_id,plan_id) values(p_user,p_institution,p_role,p_class,p_plan);
 if p_role='student' then update public.profiles set role='student' where id=p_user; end if;
end $$;
revoke all on function public.partner_link_member(uuid,uuid,text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.partner_link_member(uuid,uuid,text,uuid,uuid) to service_role;

create function public.partner_redeem_invite(p_token uuid,p_user uuid) returns void
language plpgsql security definer set search_path='' as $$
declare v public.partner_invites%rowtype;
begin
 select * into v from public.partner_invites where token=p_token for update;
 if not found or v.revoked or v.redeemed_at is not null or v.expires_at<=now() then raise exception 'Convite inválido ou expirado.'; end if;
 if not exists(select 1 from auth.users u where u.id=p_user and lower(u.email)=lower(v.email) and u.email_confirmed_at is not null) then raise exception 'Entre com o e-mail confirmado informado pela instituição.'; end if;
 perform public.partner_link_member(p_user,v.institution_id,v.role,v.class_id,v.plan_id);
 update public.partner_invites set redeemed_at=now(),redeemed_by=p_user where token=p_token;
end $$;
revoke all on function public.partner_redeem_invite(uuid,uuid) from public,anon,authenticated;
grant execute on function public.partner_redeem_invite(uuid,uuid) to service_role;
create function public.partner_release_cycle(p_institution uuid,p_period date)
returns int language plpgsql security definer set search_path='' as $$
declare m record; n int:=0;
begin
 if extract(day from p_period)<>1 or p_period<>date_trunc('month',now() at time zone 'America/Recife')::date then raise exception 'Informe o mês atual.'; end if;
 if not exists(select 1 from public.partner_institutions where id=p_institution and credit_mode='individual' and active and (contract_start is null or contract_start<=current_date) and (contract_end is null or contract_end>=current_date) for update) then raise exception 'Contrato inativo ou fora da vigência.'; end if;
 if exists(select 1 from public.partner_pool_allocations where institution_id=p_institution and period=p_period) then raise exception 'Este mês já utiliza o banco coletivo.'; end if;
 for m in select pm.user_id,p.name,p.price,p.essay_credits,p.monitoring_credits from public.partner_members pm join public.partner_plans p on p.id=pm.plan_id and p.institution_id=pm.institution_id
  join public.partner_classes c on c.id=pm.class_id and c.institution_id=pm.institution_id
  where pm.institution_id=p_institution and pm.role='student' and pm.active and p.active and c.active order by pm.user_id
 loop
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(m.user_id::text,3));
  insert into public.partner_credit_cycles(institution_id,student_id,period,plan_name,price,essay_credits,monitoring_credits)
   values(p_institution,m.user_id,p_period,m.name,m.price,m.essay_credits,m.monitoring_credits) on conflict do nothing;
  if not found then continue; end if;
  -- Carry forward unused credits. The immutable ledgers also handle cancellations/refunds.
  if m.essay_credits>0 then
   insert into public.essay_credit_transactions(student_id,transaction_type,amount_delta,description,idempotency_key) values(m.user_id,'adjustment',m.essay_credits,'Créditos institucionais • '||p_period,'partner:essay:'||m.user_id||':'||p_period);
  end if;
  if m.monitoring_credits>0 then
   insert into public.monitoring_wallet_transactions(student_id,transaction_type,amount_delta,description,idempotency_key) values(m.user_id,'adjustment',m.monitoring_credits,'Monitorias institucionais • '||p_period,'partner:monitor:'||m.user_id||':'||p_period);
   insert into public.monitoring_credit_transactions(student_id,transaction_type,amount_delta,description,idempotency_key) values(m.user_id,'adjustment',m.monitoring_credits,'Limite institucional • '||p_period,'partner:limit:'||m.user_id||':'||p_period);
  end if;
  n:=n+1;
 end loop;
 return n;
end $$;
revoke all on function public.partner_release_cycle(uuid,date) from public,anon,authenticated;
grant execute on function public.partner_release_cycle(uuid,date) to service_role;

create function public.partner_allocate_pool(p_institution uuid,p_student uuid,p_period date,p_essays int,p_monitors int,p_request uuid)
returns void language plpgsql security definer set search_path='' as $$
declare i public.partner_institutions%rowtype; used_essay bigint; used_monitor bigint;
begin
 if p_period<>date_trunc('month',now() at time zone 'America/Recife')::date or p_essays not between 1 and 500 or p_monitors not between 0 and p_essays then raise exception 'Distribuição inválida.'; end if;
 select * into i from public.partner_institutions where id=p_institution for update;
 if not found or not i.active or i.credit_mode<>'pool' or (i.contract_start is not null and i.contract_start>current_date) or (i.contract_end is not null and i.contract_end<current_date) then raise exception 'Banco coletivo indisponível.'; end if;
 if exists(select 1 from public.partner_pool_allocations where id=p_request and institution_id=p_institution and student_id=p_student and period=p_period and essay_credits=p_essays and monitoring_credits=p_monitors) then return; end if;
 if exists(select 1 from public.partner_credit_cycles where institution_id=p_institution and period=p_period) then raise exception 'Este mês já utiliza créditos individuais.'; end if;
 if not exists(select 1 from public.partner_members m join public.partner_classes c on c.id=m.class_id and c.active join public.partner_plans p on p.id=m.plan_id and p.active where m.institution_id=p_institution and m.user_id=p_student and m.role='student' and m.active) then raise exception 'Aluno, turma ou plano indisponível.'; end if;
 select coalesce(sum(essay_credits),0),coalesce(sum(monitoring_credits),0) into used_essay,used_monitor from public.partner_pool_allocations where institution_id=p_institution and period=p_period;
 if used_essay+p_essays>i.pool_essay_credits or used_monitor+p_monitors>i.pool_monitoring_credits then raise exception 'Saldo do banco coletivo insuficiente.'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_student::text,3));
 insert into public.partner_pool_allocations(id,institution_id,student_id,period,essay_credits,monitoring_credits) values(p_request,p_institution,p_student,p_period,p_essays,p_monitors);
 insert into public.essay_credit_transactions(student_id,transaction_type,amount_delta,description,idempotency_key) values(p_student,'adjustment',p_essays,'Banco coletivo institucional','partner:pool:essay:'||p_request);
 if p_monitors>0 then
  insert into public.monitoring_wallet_transactions(student_id,transaction_type,amount_delta,description,idempotency_key) values(p_student,'adjustment',p_monitors,'Banco coletivo institucional','partner:pool:monitor:'||p_request);
  insert into public.monitoring_credit_transactions(student_id,transaction_type,amount_delta,description,idempotency_key) values(p_student,'adjustment',p_monitors,'Limite de monitoria institucional','partner:pool:limit:'||p_request);
 end if;
end $$;
revoke all on function public.partner_allocate_pool(uuid,uuid,date,int,int,uuid) from public,anon,authenticated;
grant execute on function public.partner_allocate_pool(uuid,uuid,date,int,int,uuid) to service_role;
create function public.partner_release_automatic() returns jsonb language plpgsql security definer set search_path='' as $$
declare i record; total int:=0; errors int:=0; period date:=date_trunc('month',now() at time zone 'America/Recife')::date;
begin
 for i in select id from public.partner_institutions where active and auto_release and credit_mode='individual' and (contract_start is null or contract_start<=current_date) and (contract_end is null or contract_end>=current_date) order by id loop
  begin total:=total+public.partner_release_cycle(i.id,period);
  exception when others then errors:=errors+1; end;
 end loop;
 return jsonb_build_object('released',total,'failed',errors);
end $$;
revoke all on function public.partner_release_automatic() from public,anon,authenticated;
grant execute on function public.partner_release_automatic() to service_role;
-- Protect institutional accounts even when a client calls the old RPC directly.
create schema if not exists partner_private;
revoke all on schema partner_private from public,anon,authenticated;
create function partner_private.is_partner(p_user uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.partner_members where user_id=p_user)
$$;
create function partner_private.can_submit(p_user uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.partner_members m join public.partner_institutions i on i.id=m.institution_id
 join public.partner_classes c on c.id=m.class_id and c.institution_id=m.institution_id
 join public.partner_plans p on p.id=m.plan_id and p.institution_id=m.institution_id
 where m.user_id=p_user and m.role='student' and m.active and i.active and c.active and p.active
 and (i.contract_start is null or i.contract_start<=current_date) and (i.contract_end is null or i.contract_end>=current_date))
$$;
revoke all on all functions in schema partner_private from public,anon,authenticated;
create function partner_private.guard_member_capacity() returns trigger language plpgsql security definer set search_path='' as $$
declare cap int;
begin
 if new.role='student' and new.active and (tg_op='INSERT' or not old.active) then
  select maximum_students into cap from public.partner_institutions where id=new.institution_id for update;
  if cap is not null and (select count(*) from public.partner_members m where m.institution_id=new.institution_id and m.role='student' and m.active and m.user_id<>new.user_id)>=cap then raise exception 'Limite de alunos atingido.'; end if;
 end if;
 return new;
end $$;
create trigger partner_member_capacity before insert or update of active on public.partner_members for each row execute function partner_private.guard_member_capacity();
create function partner_private.guard_member_identity() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.institution_id is distinct from old.institution_id or new.user_id is distinct from old.user_id or new.role is distinct from old.role then raise exception 'Identidade institucional imutável.'; end if;
 return new;
end $$;
create trigger partner_member_identity before update on public.partner_members for each row execute function partner_private.guard_member_identity();
create function partner_private.guard_essay() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' and new.partner_theme_id is distinct from old.partner_theme_id then raise exception 'O tema institucional do envio não pode ser alterado.'; end if;
 if tg_op='INSERT' and new.partner_theme_id is not null and not exists(
  select 1 from public.partner_members m join public.partner_themes t on t.institution_id=m.institution_id and t.id=new.partner_theme_id
  where m.user_id=new.student_id and m.role='student' and m.active and t.active and (t.class_id is null or t.class_id=m.class_id)
 ) then raise exception 'Tema institucional indisponível.'; end if;
 if partner_private.is_partner(new.student_id) then
  if new.course_id is not null then raise exception 'Conta exclusivamente institucional.'; end if;
  if (tg_op='INSERT' or (new.status='submitted' and old.status in ('draft','returned'))) and not partner_private.can_submit(new.student_id) then raise exception 'Acesso institucional suspenso.'; end if;
 end if;
 return new;
end $$;
create trigger partner_scope_essay before insert or update on public.essays for each row execute function partner_private.guard_essay();
create function partner_private.guard_monitor() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status='booked' and (tg_op='INSERT' or old.status<>'booked') and partner_private.is_partner(new.booked_by)
  and not partner_private.can_submit(new.booked_by) then raise exception 'Acesso institucional suspenso.'; end if;
 return new;
end $$;
create trigger partner_scope_monitor before insert or update of status on public.monitoring_availability_slots for each row execute function partner_private.guard_monitor();
create function partner_private.guard_consumer() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if partner_private.is_partner(new.student_id) then raise exception 'Esta conta possui acesso exclusivamente institucional.'; end if;
 return new;
end $$;
create trigger partner_scope_enrollment before insert or update on public.course_enrollments for each row execute function partner_private.guard_consumer();
create trigger partner_scope_payment before insert or update on public.billing_payments for each row execute function partner_private.guard_consumer();
create trigger partner_scope_subscription before insert or update on public.billing_subscriptions for each row execute function partner_private.guard_consumer();
create trigger partner_scope_mentorship before insert or update on public.mentorship_enrollments for each row execute function partner_private.guard_consumer();
create trigger partner_scope_mentor_wallet before insert on public.mentorship_credit_transactions for each row execute function partner_private.guard_consumer();
create trigger partner_scope_accompaniment_wallet before insert on public.accompaniment_wallet_transactions for each row execute function partner_private.guard_consumer();
create trigger partner_scope_lesson_wallet before insert on public.private_lesson_wallet_transactions for each row execute function partner_private.guard_consumer();
create trigger partner_scope_interactive_wallet before insert on public.interactive_monitoring_wallet_transactions for each row execute function partner_private.guard_consumer();
-- The question bank was otherwise open to all users with role student.
create or replace function public.qb_access() returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and not partner_private.is_partner(auth.uid()) and (public.qb_staff() or exists(select 1 from public.profiles where id=auth.uid() and role='student'));
$$;
revoke all on all functions in schema partner_private from public,anon,authenticated;
commit;
