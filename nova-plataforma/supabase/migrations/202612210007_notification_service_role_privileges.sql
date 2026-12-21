begin;

-- Notification workers use the server-only service_role key. RLS bypass alone
-- does not grant PostgreSQL table privileges. Give the worker only the reads
-- it needs for dispatch, recipient history, course notices and payment checks.
grant select on table
  public.dashboard_content,
  public.notification_preferences,
  public.user_notifications,
  public.profiles,
  public.courses,
  public.billing_payments,
  public.billing_subscriptions
to service_role;

-- Delivery, retry and provider acknowledgements may update only email fields.
-- No new permissions are granted to anon or authenticated.
grant update (
  email_status,
  email_error,
  email_sent_at,
  email_provider_id,
  email_attempt_count,
  email_claim_until,
  email_next_attempt_at,
  email_retryable
) on public.user_notifications to service_role;

commit;
