begin;

create table if not exists public.notification_preferences (
  notification_type text primary key,
  label text not null,
  description text,
  email_enabled boolean not null default true,
  in_app_enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

insert into public.notification_preferences (notification_type,label,description)
values
 ('course_publication','Novo conteúdo publicado','Módulos, aulas, materiais e aulas ao vivo.'),
 ('purchase_confirmed','Compra confirmada','Confirmação de pagamento e liberação de créditos.'),
 ('essay_corrected','Redação corrigida','Aviso quando a correção estiver disponível.'),
 ('plan_expiring','Plano próximo do vencimento','Lembrete antes do encerramento do acesso.'),
 ('admin_announcement','Avisos administrativos','Comunicados enviados pela administração.')
on conflict (notification_type) do nothing;

create table if not exists public.user_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  notification_type text not null,
  title text not null,
  body text not null,
  href text,
  in_app_visible boolean not null default true,
  email_status text not null default 'not_requested' check (email_status in ('not_requested','pending','sent','failed','disabled')),
  email_error text,
  email_sent_at timestamptz,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists user_notifications_user_created_idx
on public.user_notifications(user_id, created_at desc);
create index if not exists user_notifications_unread_idx
on public.user_notifications(user_id, read_at) where read_at is null;

alter table public.notification_preferences enable row level security;
alter table public.user_notifications enable row level security;

revoke update on public.user_notifications from authenticated;
grant update (read_at) on public.user_notifications to authenticated;

drop policy if exists "Admins manage notification preferences" on public.notification_preferences;
create policy "Admins manage notification preferences"
on public.notification_preferences for all to authenticated
using (exists (select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'))
with check (exists (select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'));

drop policy if exists "Admins read notification preferences" on public.notification_preferences;
create policy "Admins read notification preferences"
on public.notification_preferences for select to authenticated
using (exists (select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'));

drop policy if exists "Users read own notifications" on public.user_notifications;
create policy "Users read own notifications"
on public.user_notifications for select to authenticated using (user_id=auth.uid());

drop policy if exists "Users update own notifications" on public.user_notifications;
create policy "Users update own notifications"
on public.user_notifications for update to authenticated
using (user_id=auth.uid()) with check (user_id=auth.uid());

drop policy if exists "Admins read all notifications" on public.user_notifications;
create policy "Admins read all notifications"
on public.user_notifications for select to authenticated
using (exists (select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'));

commit;
