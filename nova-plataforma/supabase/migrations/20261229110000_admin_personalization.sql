-- Published branding and landing pages. No secrets belong in these tables.
create table public.platform_brand_content (
 brand text primary key check (brand in ('redacao','mentoria')),
 config jsonb not null default '{}'::jsonb check (jsonb_typeof(config)='object'),
 updated_at timestamptz not null default now()
);
insert into public.platform_brand_content(brand) values ('redacao'),('mentoria');
create table public.platform_home_banners (
 id uuid primary key default gen_random_uuid(),
 brand text not null check (brand in ('redacao','mentoria','both')),
 title text not null check (length(title) between 1 and 160),
 body text not null default '' check (length(body)<=1000),
 image_path text,
 image_alt text not null default '',
 placement text not null default 'below_hero' check(placement in ('top','below_hero')),
 link_label text not null default '',
 link_href text not null default '',
 sort_order integer not null default 0,
 published boolean not null default false,
 starts_on date,
 ends_on date,
 updated_at timestamptz not null default now(),
 check (starts_on is null or ends_on is null or starts_on<=ends_on)
);
create table public.platform_design_history (
 id uuid primary key default gen_random_uuid(),
 entity text not null check(entity in ('brand','banner')),
 row_key text not null,
 snapshot jsonb not null,
 changed_at timestamptz not null default now(),
 changed_by uuid default auth.uid()
);
create index platform_design_history_recent on public.platform_design_history(changed_at desc);
alter table public.platform_brand_content enable row level security;
alter table public.platform_home_banners enable row level security;
alter table public.platform_design_history enable row level security;
revoke all on public.platform_brand_content, public.platform_home_banners, public.platform_design_history from anon,authenticated;
grant select on public.platform_brand_content,public.platform_home_banners to anon,authenticated;
grant insert,update,delete on public.platform_brand_content,public.platform_home_banners to authenticated;
grant select,insert on public.platform_design_history to authenticated;
create policy brand_public_read on public.platform_brand_content for select to anon,authenticated using(true);
create policy brand_admin_write on public.platform_brand_content for all to authenticated using((select public.is_admin())) with check((select public.is_admin()));
create policy banner_public_read on public.platform_home_banners for select to anon,authenticated using(published and (starts_on is null or starts_on<=(now() at time zone 'America/Recife')::date) and (ends_on is null or ends_on>=(now() at time zone 'America/Recife')::date));
create policy banner_admin_write on public.platform_home_banners for all to authenticated using((select public.is_admin())) with check((select public.is_admin()));
create policy design_history_admin_read on public.platform_design_history for select to authenticated using((select public.is_admin()));
create policy design_history_admin_insert on public.platform_design_history for insert to authenticated with check((select public.is_admin()) and changed_by=(select auth.uid()));
create function public.log_platform_design_change() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 insert into public.platform_design_history(entity,row_key,snapshot) values (case when TG_TABLE_NAME='platform_brand_content' then 'brand' else 'banner' end,case when TG_TABLE_NAME='platform_brand_content' then to_jsonb(old)->>'brand' else to_jsonb(old)->>'id' end,to_jsonb(old));
 if TG_OP='DELETE' then return old; end if;
 new.updated_at=now(); return new;
end;$$;
revoke execute on function public.log_platform_design_change() from public,anon,authenticated;
create trigger platform_brand_history before update or delete on public.platform_brand_content for each row execute function public.log_platform_design_change();
create trigger platform_banner_history before update or delete on public.platform_home_banners for each row execute function public.log_platform_design_change();
-- Public image assets; drafts may be stored, so never upload confidential material.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('platform-design','platform-design',true,4194304,array['image/jpeg','image/png','image/webp']);
create policy platform_design_admin_insert on storage.objects for insert to authenticated with check(bucket_id='platform-design' and (select public.is_admin()));
create policy platform_design_admin_delete on storage.objects for delete to authenticated using(bucket_id='platform-design' and (select public.is_admin()));
create policy platform_design_admin_select on storage.objects for select to authenticated using(bucket_id='platform-design' and (select public.is_admin()));
