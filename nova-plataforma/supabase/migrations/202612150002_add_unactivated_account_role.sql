-- Adds a neutral role for accounts that have not completed a purchase.
-- Keep this migration to one statement: PostgreSQL requires a new enum value
-- to be committed before it can be used by subsequent migrations.
alter type public.app_role add value if not exists 'account';
