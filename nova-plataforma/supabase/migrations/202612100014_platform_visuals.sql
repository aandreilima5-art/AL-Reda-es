-- Visual identity assets: one global background and public course cover images.
begin;

create table if not exists public.platform_visual_settings (
  id boolean primary key default true check (id = true),
  background_path text,
  updated_at timestamptz not null default now()
);

insert into public.platform_visual_settings (id)
values (true)
on conflict (id) do nothing;

alter table public.platform_visual_settings enable row level security;
revoke all on public.platform_visual_settings from anon, authenticated;
grant select on public.platform_visual_settings to anon, authenticated;
grant update (background_path, updated_at) on public.platform_visual_settings to authenticated;

create policy "platform_visual_settings_read"
on public.platform_visual_settings for select
to anon, authenticated
using (true);

create policy "platform_visual_settings_admin_update"
on public.platform_visual_settings for update
to authenticated
using (public.is_admin())
with check (public.is_admin());

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'platform-visuals',
  'platform-visuals',
  true,
  8388608,
  array['image/jpeg','image/png','image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy "platform_visuals_admin_insert"
on storage.objects for insert to authenticated
with check (bucket_id = 'platform-visuals' and public.is_admin());

create policy "platform_visuals_admin_update"
on storage.objects for update to authenticated
using (bucket_id = 'platform-visuals' and public.is_admin())
with check (bucket_id = 'platform-visuals' and public.is_admin());

create policy "platform_visuals_admin_delete"
on storage.objects for delete to authenticated
using (bucket_id = 'platform-visuals' and public.is_admin());

commit;
