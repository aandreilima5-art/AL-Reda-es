-- Preserve existing banners and allow administrators to publish image-only artwork.
alter table public.platform_home_banners
  add column display_mode text not null default 'image_text',
  add constraint platform_home_banners_display_mode_check
    check (display_mode in ('image_text', 'image_only')),
  add constraint platform_home_banners_image_only_requires_image
    check (display_mode <> 'image_only' or (image_path is not null and btrim(image_path) <> ''));
