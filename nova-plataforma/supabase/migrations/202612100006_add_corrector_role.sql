-- AM Platform: introduce a distinct corrector role.
-- Run this migration before the essay and correction schema.
-- Keep this enum change isolated: PostgreSQL requires a new enum value
-- to be committed before it can be used by later statements.

alter type public.app_role add value if not exists 'corrector';
