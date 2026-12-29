-- Add a full-page-width carousel without changing existing banner selections.
alter table public.platform_home_banners
  drop constraint platform_home_banners_display_mode_check,
  drop constraint platform_home_banners_image_only_requires_image,
  add constraint platform_home_banners_display_mode_check
    check (display_mode in ('image_text','image_only','full_width_carousel')),
  add constraint platform_home_banners_image_only_requires_image
    check (display_mode = 'image_text' or (image_path is not null and btrim(image_path) <> ''));
