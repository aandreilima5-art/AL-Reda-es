-- Permite que mentor e aluno vejam apenas o nome do participante vinculado à sua matrícula.
create policy profiles_read_mentorship_participants
on public.profiles for select to authenticated
using (
  exists (
    select 1
    from public.mentorship_enrollments e
    where e.status = 'active'
      and (
        (e.student_id = public.profiles.id and e.mentor_id = (select auth.uid()))
        or
        (e.mentor_id = public.profiles.id and e.student_id = (select auth.uid()))
      )
  )
);
