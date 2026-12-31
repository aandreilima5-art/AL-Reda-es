begin;
-- Linked attachments cannot be deleted by an uploader, even if their monitor role
-- is later revoked and row-level security no longer allows them to see the message.
create or replace function public.monitoring_media_is_attached(p_path text)
returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and split_part(p_path,'/',1)=auth.uid()::text and
 exists(select 1 from public.monitoring_message_media m where m.path=p_path);
$$;
revoke all on function public.monitoring_media_is_attached(text) from public,anon;
grant execute on function public.monitoring_media_is_attached(text) to authenticated;
drop policy if exists monitoring_media_cleanup on storage.objects;
create policy monitoring_media_cleanup on storage.objects for delete to authenticated using(
 bucket_id='monitoring-media' and split_part(name,'/',1)=auth.uid()::text
 and not public.monitoring_media_is_attached(name));
commit;
