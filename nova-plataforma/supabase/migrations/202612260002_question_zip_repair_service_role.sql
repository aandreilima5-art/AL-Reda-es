begin;

-- The ZIP import server action verifies the authenticated administrator before
-- constructing the service-role client. RLS and client grants stay unchanged.
grant select on table public.qb_questions to service_role;
grant update (stem, media_path, requires_image, fingerprint, updated_at)
  on table public.qb_questions to service_role;

notify pgrst, 'reload schema';
commit;
