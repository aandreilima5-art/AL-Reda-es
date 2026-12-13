-- Add mentorship-only packages to the existing PIX catalog.
-- This enum change is isolated because PostgreSQL requires a commit before
-- a newly-added enum value can be used.
alter type public.billing_product_kind add value if not exists 'mentorship_credit_pack';
