-- AM Platform: administrative course-enrollment operation and commercial-plan integrity.
-- Apply after 202612100009_atomic_payment_and_essay_credits.sql.
-- Enrollment remains a separate, explicit admin action; payments never enroll students.
begin;

-- The original schema reserved plan_id but did not connect it to the commercial
-- catalog. Link it to billing_products so an enrollment can retain its plan.
alter table public.course_enrollments
  add constraint course_enrollments_plan_id_fkey
  foreign key (plan_id)
  references public.billing_products(id)
  on delete set null;

create index course_enrollments_plan_idx
  on public.course_enrollments(plan_id)
  where plan_id is not null;

-- Admin-only operation to activate an enrollment. Re-activating an already
-- active student/course pair updates that row instead of creating a duplicate.
-- A course plan must either target this course directly or include it in a bundle.
create function public.admin_activate_course_enrollment(
  target_student_id uuid,
  target_course_id uuid,
  enrollment_starts_at timestamptz default now(),
  enrollment_ends_at timestamptz default null,
  selected_plan_id uuid default null,
  enrollment_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  enrollment_id uuid;
begin
  if not public.is_admin() then
    raise exception 'Apenas administradores podem criar matrículas.';
  end if;

  if enrollment_starts_at is null
     or (enrollment_ends_at is not null and enrollment_ends_at <= enrollment_starts_at) then
    raise exception 'O período da matrícula é inválido.';
  end if;

  if not exists (
    select 1 from public.profiles p
    where p.id = target_student_id
      and p.role = 'student'::public.app_role
  ) then
    raise exception 'O usuário informado não é um aluno ativo da plataforma.';
  end if;

  if not exists (
    select 1 from public.courses c
    where c.id = target_course_id
  ) then
    raise exception 'Curso não encontrado.';
  end if;

  if selected_plan_id is not null and not exists (
    select 1
    from public.billing_products bp
    where bp.id = selected_plan_id
      and (
        (
          bp.product_type = 'course_subscription'::public.billing_product_kind
          and bp.course_id = target_course_id
        )
        or
        (
          bp.product_type = 'course_bundle'::public.billing_product_kind
          and exists (
            select 1
            from public.course_bundle_items bi
            where bi.bundle_id = bp.bundle_id
              and bi.course_id = target_course_id
          )
        )
      )
  ) then
    raise exception 'O plano selecionado não contempla este curso.';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
      target_student_id::text || ':' || target_course_id::text,
      4
    )
  );

  insert into public.course_enrollments (
    course_id,
    student_id,
    status,
    starts_at,
    ends_at,
    plan_id,
    enrollment_source,
    admin_note,
    created_by
  )
  values (
    target_course_id,
    target_student_id,
    'active'::public.enrollment_status,
    enrollment_starts_at,
    enrollment_ends_at,
    selected_plan_id,
    'admin',
    nullif(btrim(enrollment_note), ''),
    (select auth.uid())
  )
  on conflict (course_id, student_id) where status = 'active'
  do update set
    starts_at = excluded.starts_at,
    ends_at = excluded.ends_at,
    plan_id = excluded.plan_id,
    enrollment_source = 'admin',
    admin_note = excluded.admin_note,
    updated_at = now()
  returning id into enrollment_id;

  return enrollment_id;
end;
$$;

revoke all on function public.admin_activate_course_enrollment(
  uuid, uuid, timestamptz, timestamptz, uuid, text
) from public, anon;
grant execute on function public.admin_activate_course_enrollment(
  uuid, uuid, timestamptz, timestamptz, uuid, text
) to authenticated;

commit;
