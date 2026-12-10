-- Private Supabase Storage buckets and access policies.
-- Essay bucket policies will be added alongside the essays schema, when ownership
-- and correction-assignment tables exist. All three buckets are private from creation.
begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  (
    'course-materials',
    'course-materials',
    false,
    26214400,
    array[
      'application/pdf',
      'image/jpeg',
      'image/png',
      'text/plain',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ]
  ),
  (
    'essay-submissions',
    'essay-submissions',
    false,
    26214400,
    array[
      'application/pdf',
      'image/jpeg',
      'image/png',
      'text/plain',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ]
  ),
  (
    'essay-corrections',
    'essay-corrections',
    false,
    26214400,
    array[
      'application/pdf',
      'image/jpeg',
      'image/png',
      'text/plain',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ]
  )
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Object paths in course-materials must begin with the course UUID:
-- {course_id}/{opaque-file-name}. Students can read only published materials
-- explicitly registered in course_materials; instructors/admins can manage files.
create policy "course_materials_storage_read_authorized"
on storage.objects for select to authenticated
using (
  bucket_id = 'course-materials'
  and exists (
    select 1
    from public.course_materials cm
    where cm.storage_path = storage.objects.name
      and (
        public.is_admin()
        or public.is_active_course_instructor(cm.course_id)
        or (
          cm.status = 'published'::public.publication_status
          and public.has_active_enrollment(cm.course_id)
        )
      )
  )
);

create policy "course_materials_storage_insert_instructors"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'course-materials'
  and (
    public.is_admin()
    or public.is_active_course_instructor(
      case
        when split_part(name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}
);

create policy "course_materials_storage_update_instructors"
on storage.objects for update to authenticated
using (
  bucket_id = 'course-materials'
  and split_part(name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and (
    public.is_admin()
    or public.is_active_course_instructor(split_part(name, '/', 1)::uuid)
  )
)
with check (
  bucket_id = 'course-materials'
  and split_part(name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and (
    public.is_admin()
    or public.is_active_course_instructor(split_part(name, '/', 1)::uuid)
  )
);

create policy "course_materials_storage_delete_admin"
on storage.objects for delete to authenticated
using (
  bucket_id = 'course-materials'
  and public.is_admin()
);

commit;

        then split_part(name, '/', 1)::uuid
        else null
      end
    )
  )
);

create policy "course_materials_storage_update_instructors"
on storage.objects for update to authenticated
using (
  bucket_id = 'course-materials'
  and (
    public.is_admin()
    or public.is_active_course_instructor(
      case
        when split_part(name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}
)
with check (
  bucket_id = 'course-materials'
  and split_part(name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and (
    public.is_admin()
    or public.is_active_course_instructor(split_part(name, '/', 1)::uuid)
  )
);

create policy "course_materials_storage_delete_admin"
on storage.objects for delete to authenticated
using (
  bucket_id = 'course-materials'
  and public.is_admin()
);

commit;

        then split_part(name, '/', 1)::uuid
        else null
      end
    )
  )
)
with check (
  bucket_id = 'course-materials'
  and (
    public.is_admin()
    or public.is_active_course_instructor(
      case
        when split_part(name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}
);

create policy "course_materials_storage_delete_admin"
on storage.objects for delete to authenticated
using (
  bucket_id = 'course-materials'
  and public.is_admin()
);

commit;

        then split_part(name, '/', 1)::uuid
        else null
      end
    )
  )
);

create policy "course_materials_storage_delete_admin"
on storage.objects for delete to authenticated
using (
  bucket_id = 'course-materials'
  and public.is_admin()
);

commit;
