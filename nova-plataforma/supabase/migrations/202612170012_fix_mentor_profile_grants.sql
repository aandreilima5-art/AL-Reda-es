-- Corrige permissões de leitura do acesso independente de mentor.
-- A política RLS não concede privilégios SQL por si só.
begin;
grant usage on schema public to authenticated;
grant select on table public.mentor_profiles to authenticated;
grant execute on function public.set_mentor_access(uuid,boolean) to authenticated;
commit;
