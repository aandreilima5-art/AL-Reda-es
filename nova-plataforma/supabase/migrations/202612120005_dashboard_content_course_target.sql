-- Permite direcionar temas e avisos para todos os alunos ou para um curso específico.
alter table public.dashboard_content
  add column if not exists course_id uuid references public.courses(id) on delete cascade;

create index if not exists dashboard_content_course_idx
  on public.dashboard_content (course_id, published, starts_at desc);

drop policy if exists "Students read published dashboard content" on public.dashboard_content;
create policy "Students read published dashboard content"
  on public.dashboard_content for select to authenticated
  using (
    published = true
    and starts_at <= now()
    and (ends_at is null or ends_at > now())
    and exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'student'
    )
    and (
      course_id is null
      or exists (
        select 1 from public.course_enrollments ce
        where ce.student_id = auth.uid()
          and ce.course_id = dashboard_content.course_id
          and ce.status = 'active'
          and ce.starts_at <= now()
          and (ce.ends_at is null or ce.ends_at > now())
      )
    )
  );
