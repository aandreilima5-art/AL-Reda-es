create or replace function public.list_private_lesson_teachers(target_subject_id uuid)
returns table(profile_id uuid, full_name text, bio text, modalities text[])
language sql stable security definer set search_path=''
as $$
 select t.profile_id, coalesce(nullif(trim(p.full_name),''),'Professor'), t.bio, t.modalities
 from public.private_lesson_teacher_subjects ts
 join public.private_teacher_profiles t on t.profile_id=ts.teacher_id and t.is_enabled=true
 join public.private_lesson_subjects s on s.id=ts.subject_id and s.is_active=true
 join public.profiles p on p.id=t.profile_id
 where ts.subject_id=target_subject_id and ts.is_active=true
 order by p.full_name;
$$;
revoke all on function public.list_private_lesson_teachers(uuid) from public,anon;
grant execute on function public.list_private_lesson_teachers(uuid) to authenticated;
