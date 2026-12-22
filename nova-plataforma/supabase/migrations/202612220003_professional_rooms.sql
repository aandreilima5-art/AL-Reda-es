begin;
create or replace function public.professional_room_services()
returns text[] language sql stable security definer set search_path='' as $$
 select array_remove(array[
  case when exists(select 1 from public.corrector_profiles c where c.profile_id=auth.uid() and c.is_enabled) then 'essay' end,
  case when exists(select 1 from public.mentor_profiles c where c.profile_id=auth.uid() and c.is_enabled) then 'mentorship' end,
  case when exists(select 1 from public.accompaniment_monitor_profiles c where c.profile_id=auth.uid() and c.is_enabled) then 'simulado' end,
  case when exists(select 1 from public.private_teacher_profiles c where c.profile_id=auth.uid() and c.is_enabled) then 'lesson' end
 ],null);
$$;
revoke all on function public.professional_room_services() from public,anon;
grant execute on function public.professional_room_services() to authenticated;
create table if not exists public.professional_meeting_rooms (
 professional_id uuid not null references public.profiles(id) on delete cascade,
 service text not null check(service in ('essay','mentorship','simulado','lesson')),
 meeting_url text not null check(meeting_url ~ '^https://meet\.google\.com/[a-z]{3}-[a-z]{4}-[a-z]{3}$'),
 updated_at timestamptz not null default now(),
 primary key(professional_id,service)
);
alter table public.professional_meeting_rooms enable row level security;
revoke all on public.professional_meeting_rooms from public,anon,authenticated;
grant select on public.professional_meeting_rooms to authenticated;
drop policy if exists own_professional_room_select on public.professional_meeting_rooms;
create policy own_professional_room_select on public.professional_meeting_rooms for select to authenticated using(professional_id=auth.uid() and service=any(public.professional_room_services()));
create or replace function public.save_professional_room(target_service text,target_url text)
returns void language plpgsql security definer set search_path='' as $$
declare link text:=btrim(coalesce(target_url,''));
begin
 if auth.uid() is null or not coalesce(target_service=any(public.professional_room_services()),false) then raise exception 'Serviço não autorizado.'; end if;
 if link='' then delete from public.professional_meeting_rooms where professional_id=auth.uid() and service=target_service;return;end if;
 if link !~ '^https://meet\.google\.com/[a-z]{3}-[a-z]{4}-[a-z]{3}$' then raise exception 'Informe um link direto do Google Meet no formato https://meet.google.com/abc-defg-hij.'; end if;
 insert into public.professional_meeting_rooms(professional_id,service,meeting_url) values(auth.uid(),target_service,link) on conflict(professional_id,service) do update set meeting_url=excluded.meeting_url,updated_at=now();
end; $$;
revoke all on function public.save_professional_room(text,text) from public,anon;
grant execute on function public.save_professional_room(text,text) to authenticated;
-- Only booking participants may receive the reusable link. Students get it
-- from 10 minutes before until the scheduled end, while staff can prepare.
create or replace function public.get_professional_booking_room(target_service text,target_booking uuid)
returns text language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid(); sid uuid; pid uuid; starts timestamptz; ends timestamptz; link text;
begin
 if actor is null then return null; end if;
 case target_service
 when 'essay' then select s.booked_by,s.created_by,s.starts_at,s.ends_at into sid,pid,starts,ends from public.monitoring_availability_slots s join public.corrector_profiles c on c.profile_id=s.created_by and c.is_enabled where s.id=target_booking and s.status='booked';
 when 'simulado' then select b.student_id,b.monitor_id,s.starts_at,s.ends_at into sid,pid,starts,ends from public.accompaniment_bookings b join public.accompaniment_availability_slots s on s.id=b.slot_id join public.accompaniment_monitor_profiles c on c.profile_id=b.monitor_id and c.is_enabled where b.id=target_booking and b.status='scheduled';
 when 'mentorship' then select e.student_id,e.mentor_id,s.scheduled_at,s.scheduled_at+make_interval(mins=>s.duration_minutes) into sid,pid,starts,ends from public.mentorship_sessions s join public.mentorship_enrollments e on e.id=s.enrollment_id join public.mentor_profiles m on m.profile_id=e.mentor_id and m.is_enabled where s.id=target_booking and s.status='scheduled';
 when 'lesson' then select r.student_id,r.teacher_id,r.requested_at,r.requested_at+interval '1 hour' into sid,pid,starts,ends from public.private_lesson_requests r join public.private_teacher_profiles c on c.profile_id=r.teacher_id and c.is_enabled where r.id=target_booking and r.status in ('accepted','scheduled') and r.requested_at is not null;
 else return null;
 end case;
 if sid is null or pid is null or (actor<>sid and actor<>pid) then return null; end if;
 if actor=sid and (now()<starts-interval '10 minutes' or now()>ends) then return null; end if;
 select meeting_url into link from public.professional_meeting_rooms where professional_id=pid and service=target_service;
 return link;
end; $$;
revoke all on function public.get_professional_booking_room(text,uuid) from public,anon;
grant execute on function public.get_professional_booking_room(text,uuid) to authenticated;
commit;
