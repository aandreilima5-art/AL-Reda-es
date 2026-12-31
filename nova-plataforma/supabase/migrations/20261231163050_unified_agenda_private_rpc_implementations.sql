-- Keep elevated implementations in the private, non-exposed schema.
-- The REST API exposes only narrow invoker wrappers; the inner functions
-- retain their own auth.uid()/ownership checks.
grant usage on schema agenda_private to authenticated;
create policy agenda_blocks_no_client_access on agenda_private.blocks as restrictive for all to authenticated using(false) with check(false);
alter function public.my_essay_streak() security invoker;
alter function public.my_unified_agenda(timestamptz,timestamptz) set schema agenda_private;
alter function public.save_professional_agenda_block(timestamptz,timestamptz,text) set schema agenda_private;
alter function public.remove_professional_agenda_block(uuid) set schema agenda_private;
alter function public.student_available_mentorship_slots(uuid) set schema agenda_private;
alter function public.list_available_unified_simulado_slots() set schema agenda_private;
alter function public.mentor_card_alerts() set schema agenda_private;
create or replace function public.my_unified_agenda(p_from timestamptz,p_to timestamptz)
returns jsonb language sql stable security invoker set search_path='' as $$ select agenda_private.my_unified_agenda(p_from,p_to) $$;
create or replace function public.save_professional_agenda_block(p_from timestamptz,p_to timestamptz,p_label text)
returns uuid language sql security invoker set search_path='' as $$ select agenda_private.save_professional_agenda_block(p_from,p_to,p_label) $$;
create or replace function public.remove_professional_agenda_block(p_id uuid)
returns void language sql security invoker set search_path='' as $$ select agenda_private.remove_professional_agenda_block(p_id) $$;
create or replace function public.student_available_mentorship_slots(p_enrollment uuid)
returns table(starts_at timestamptz,duration integer) language sql stable security invoker set search_path='' as $$ select * from agenda_private.student_available_mentorship_slots(p_enrollment) $$;
create or replace function public.list_available_unified_simulado_slots()
returns table(id uuid,starts_at timestamptz,ends_at timestamptz,monitor_id uuid) language sql stable security invoker set search_path='' as $$ select * from agenda_private.list_available_unified_simulado_slots() $$;
create or replace function public.mentor_card_alerts()
returns jsonb language sql stable security invoker set search_path='' as $$ select agenda_private.mentor_card_alerts() $$;
revoke all on function public.my_unified_agenda(timestamptz,timestamptz),public.save_professional_agenda_block(timestamptz,timestamptz,text),public.remove_professional_agenda_block(uuid),public.student_available_mentorship_slots(uuid),public.list_available_unified_simulado_slots(),public.mentor_card_alerts() from public,anon;
grant execute on function public.my_unified_agenda(timestamptz,timestamptz),public.save_professional_agenda_block(timestamptz,timestamptz,text),public.remove_professional_agenda_block(uuid),public.student_available_mentorship_slots(uuid),public.list_available_unified_simulado_slots(),public.mentor_card_alerts() to authenticated;
revoke all on all functions in schema agenda_private from public,anon,authenticated;
grant execute on function agenda_private.my_unified_agenda(timestamptz,timestamptz),agenda_private.save_professional_agenda_block(timestamptz,timestamptz,text),agenda_private.remove_professional_agenda_block(uuid),agenda_private.student_available_mentorship_slots(uuid),agenda_private.list_available_unified_simulado_slots(),agenda_private.mentor_card_alerts() to authenticated;
