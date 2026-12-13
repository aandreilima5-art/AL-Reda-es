-- Depoimentos públicos de alunos para a página inicial e login.
create table if not exists public.student_testimonials (
  id uuid primary key default gen_random_uuid(),
  student_name text not null,
  course_name text,
  feedback text not null,
  score_label text,
  photo_path text,
  show_home boolean not null default true,
  show_login boolean not null default true,
  is_published boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.student_testimonials enable row level security;

drop policy if exists student_testimonials_public_read on public.student_testimonials;
create policy student_testimonials_public_read
on public.student_testimonials for select
to anon, authenticated
using (is_published = true);

drop policy if exists student_testimonials_admin_all on public.student_testimonials;
create policy student_testimonials_admin_all
on public.student_testimonials for all
to authenticated
using (public.is_admin())
with check (public.is_admin());

grant select on public.student_testimonials to anon, authenticated;
grant insert, update, delete on public.student_testimonials to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('student-testimonials', 'student-testimonials', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 5242880, allowed_mime_types = array['image/jpeg','image/png','image/webp'];

drop policy if exists student_testimonials_photo_public_read on storage.objects;
create policy student_testimonials_photo_public_read
on storage.objects for select
to anon, authenticated
using (bucket_id = 'student-testimonials');

drop policy if exists student_testimonials_photo_admin_insert on storage.objects;
create policy student_testimonials_photo_admin_insert
on storage.objects for insert
to authenticated
with check (bucket_id = 'student-testimonials' and public.is_admin());

drop policy if exists student_testimonials_photo_admin_update on storage.objects;
create policy student_testimonials_photo_admin_update
on storage.objects for update
to authenticated
using (bucket_id = 'student-testimonials' and public.is_admin())
with check (bucket_id = 'student-testimonials' and public.is_admin());

drop policy if exists student_testimonials_photo_admin_delete on storage.objects;
create policy student_testimonials_photo_admin_delete
on storage.objects for delete
to authenticated
using (bucket_id = 'student-testimonials' and public.is_admin());
