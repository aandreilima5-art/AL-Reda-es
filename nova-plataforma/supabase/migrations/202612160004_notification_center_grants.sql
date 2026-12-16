-- Grant the SQL privileges required by the notification center.
-- RLS policies continue to enforce which rows each authenticated user can access.
begin;

grant select, insert, update, delete
on public.notification_preferences
to authenticated;

grant select, insert, update, delete
on public.user_notifications
to authenticated;

commit;
