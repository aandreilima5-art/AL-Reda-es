create table if not exists public.dashboard_content (
  id uuid primary key default gen_random_uuid(),
  content_type text not null check (content_type in ('weekly_topic','announcement')),
  title text not null check (char_length(title) between 1 and 180),
  body text not null check (char_length(body) between 1 and 12000),
  published boolean not null default false,
  pinned boolean not null default false,
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint dashboard_content_dates_check check (ends_at is null or ends_at > starts_at)
);

create index if not exists dashboard_content_visible_idx
  on public.dashboard_content (content_type, published, starts_at desc);

alter table public.dashboard_content enable row level security;

drop policy if exists "Admins manage dashboard content" on public.dashboard_content;
create policy "Admins manage dashboard content"
  on public.dashboard_content for all to authenticated
  using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'))
  with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'));

drop policy if exists "Students read published dashboard content" on public.dashboard_content;
create policy "Students read published dashboard content"
  on public.dashboard_content for select to authenticated
  using (
    published = true
    and starts_at <= now()
    and (ends_at is null or ends_at > now())
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'student')
  );

grant select, insert, update, delete on public.dashboard_content to authenticated;
