begin;

create table if not exists public.team_profiles (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  role_title text not null default '',
  responsibilities text not null default '',
  bio text not null default '',
  photo_path text,
  photo_position_x integer not null default 50 check (photo_position_x between 0 and 100),
  photo_position_y integer not null default 50 check (photo_position_y between 0 and 100),
  sort_order integer not null default 0,
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists team_profiles_public_order_idx
  on public.team_profiles (is_published, sort_order, created_at);

alter table public.team_profiles enable row level security;
revoke all on public.team_profiles from anon, authenticated;
grant select on public.team_profiles to anon, authenticated;
grant insert, update, delete on public.team_profiles to authenticated;

drop policy if exists "team_profiles_public_read" on public.team_profiles;
create policy "team_profiles_public_read"
  on public.team_profiles for select to anon, authenticated
  using (is_published or public.is_admin());

drop policy if exists "team_profiles_admin_insert" on public.team_profiles;
create policy "team_profiles_admin_insert"
  on public.team_profiles for insert to authenticated
  with check (public.is_admin());

drop policy if exists "team_profiles_admin_update" on public.team_profiles;
create policy "team_profiles_admin_update"
  on public.team_profiles for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "team_profiles_admin_delete" on public.team_profiles;
create policy "team_profiles_admin_delete"
  on public.team_profiles for delete to authenticated
  using (public.is_admin());

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('team-profiles', 'team-profiles', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg','image/png','image/webp'];

drop policy if exists "team_profiles_photos_public_read" on storage.objects;
create policy "team_profiles_photos_public_read"
  on storage.objects for select to anon, authenticated
  using (bucket_id = 'team-profiles');

drop policy if exists "team_profiles_photos_admin_insert" on storage.objects;
create policy "team_profiles_photos_admin_insert"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'team-profiles' and public.is_admin());

drop policy if exists "team_profiles_photos_admin_update" on storage.objects;
create policy "team_profiles_photos_admin_update"
  on storage.objects for update to authenticated
  using (bucket_id = 'team-profiles' and public.is_admin())
  with check (bucket_id = 'team-profiles' and public.is_admin());

drop policy if exists "team_profiles_photos_admin_delete" on storage.objects;
create policy "team_profiles_photos_admin_delete"
  on storage.objects for delete to authenticated
  using (bucket_id = 'team-profiles' and public.is_admin());

commit;
