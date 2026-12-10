-- AM Platform: essays, prompts, rubrics, correctors, assignments and earnings.
-- Apply after 202612100006_add_corrector_role.sql.
begin;

create type public.essay_status as enum
  ('draft', 'submitted', 'assigned', 'in_review', 'returned', 'cancelled');
create type public.assignment_status as enum
  ('active', 'completed', 'cancelled');
create type public.correction_status as enum
  ('draft', 'in_progress', 'completed');

create table public.essay_prompts (
  id uuid primary key default gen_random_uuid(),
  course_id uuid references public.courses(id) on delete cascade,
  title text not null,
  statement text not null,
  instructions text,
  status public.publication_status not null default 'draft',
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index essay_prompts_course_idx on public.essay_prompts(course_id, status);

create table public.essay_rubrics (
  id uuid primary key default gen_random_uuid(),
  course_id uuid references public.courses(id) on delete cascade,
  title text not null,
  description text,
  max_score numeric(7,2) not null default 100 check (max_score > 0),
  is_active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.rubric_criteria (
  id uuid primary key default gen_random_uuid(),
  rubric_id uuid not null references public.essay_rubrics(id) on delete cascade,
  title text not null,
  description text,
  max_score numeric(7,2) not null check (max_score > 0),
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);
create index rubric_criteria_order_idx on public.rubric_criteria(rubric_id, sort_order);

create table public.corrector_profiles (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  bio text,
  is_available boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.corrector_specialties (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  description text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.corrector_specialty_links (
  corrector_id uuid not null references public.corrector_profiles(profile_id) on delete cascade,
  specialty_id uuid not null references public.corrector_specialties(id) on delete restrict,
  primary key (corrector_id, specialty_id)
);

create table public.essays (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete restrict,
  course_id uuid references public.courses(id) on delete restrict,
  prompt_id uuid references public.essay_prompts(id) on delete set null,
  rubric_id uuid references public.essay_rubrics(id) on delete set null,
  title text not null,
  submission_text text,
  storage_path text,
  status public.essay_status not null default 'draft',
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (submission_text is not null or storage_path is not null),
  check (status = 'draft' or submitted_at is not null)
);
create index essays_student_idx on public.essays(student_id, created_at desc);
create index essays_course_idx on public.essays(course_id, status);

create table public.essay_assignments (
  id uuid primary key default gen_random_uuid(),
  essay_id uuid not null references public.essays(id) on delete cascade,
  corrector_id uuid not null references public.corrector_profiles(profile_id) on delete restrict,
  status public.assignment_status not null default 'active',
  assigned_by uuid references public.profiles(id) on delete set null,
  assigned_at timestamptz not null default now(),
  completed_at timestamptz,
  cancelled_at timestamptz
);
create unique index essay_one_active_assignment_idx
  on public.essay_assignments(essay_id) where status = 'active';
create index essay_assignments_corrector_idx
  on public.essay_assignments(corrector_id, status, assigned_at desc);

create table public.essay_corrections (
  id uuid primary key default gen_random_uuid(),
  essay_id uuid not null references public.essays(id) on delete cascade,
  assignment_id uuid not null references public.essay_assignments(id) on delete restrict,
  corrector_id uuid not null references public.corrector_profiles(profile_id) on delete restrict,
  status public.correction_status not null default 'draft',
  score numeric(7,2) check (score is null or score >= 0),
  general_feedback text,
  criterion_scores jsonb not null default '[]'::jsonb,
  correction_storage_path text,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (assignment_id),
  check (status <> 'completed' or completed_at is not null)
);
create index essay_corrections_essay_idx on public.essay_corrections(essay_id, created_at desc);

-- Rates are effective-dated. Completed earnings store a snapshot and are never recalculated.
create table public.corrector_rates (
  id uuid primary key default gen_random_uuid(),
  corrector_id uuid not null references public.corrector_profiles(profile_id) on delete restrict,
  amount numeric(10,2) not null check (amount >= 0),
  currency text not null default 'BRL' check (currency = 'BRL'),
  effective_at timestamptz not null default now(),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index corrector_rates_effective_idx
  on public.corrector_rates(corrector_id, effective_at desc);

create table public.corrector_earnings (
  id uuid primary key default gen_random_uuid(),
  correction_id uuid not null unique references public.essay_corrections(id) on delete restrict,
  corrector_id uuid not null references public.corrector_profiles(profile_id) on delete restrict,
  rate_id uuid references public.corrector_rates(id) on delete set null,
  amount_snapshot numeric(10,2) not null check (amount_snapshot >= 0),
  currency text not null default 'BRL' check (currency = 'BRL'),
  earned_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index corrector_earnings_corrector_idx
  on public.corrector_earnings(corrector_id, earned_at desc);

-- Security-definer predicates avoid recursive RLS evaluation across assignment/essay tables.
create function public.is_assigned_corrector(target_essay_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.essay_assignments a
    where a.essay_id = target_essay_id
      and a.corrector_id = (select auth.uid())
      and a.status = 'active'::public.assignment_status
  );
$$;

create function public.is_essay_owner(target_essay_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.essays e
    where e.id = target_essay_id and e.student_id = (select auth.uid())
  );
$$;

create function public.is_public_corrector(target_user_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.corrector_profiles cp
    join public.profiles p on p.id = cp.profile_id
    where cp.profile_id = target_user_id
      and cp.is_available = true
      and p.role = 'corrector'::public.app_role
  );
$$;

-- A single administrative RPC is the supported way to grant/revoke global roles.
create function public.admin_set_profile_role(target_user_id uuid, new_role public.app_role)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Apenas administradores podem alterar papéis.';
  end if;
  update public.profiles set role = new_role where id = target_user_id;
  if not found then
    raise exception 'Perfil não encontrado.';
  end if;
  if new_role = 'corrector'::public.app_role then
    insert into public.corrector_profiles(profile_id)
    values (target_user_id) on conflict (profile_id) do nothing;
  elsif new_role <> 'corrector'::public.app_role then
    update public.corrector_profiles set is_available = false
    where profile_id = target_user_id;
  end if;
end;
$$;

create function public.create_corrector_earning()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  selected_rate public.corrector_rates%rowtype;
begin
  if new.status = 'completed'::public.correction_status
     and (tg_op = 'INSERT' or old.status <> 'completed'::public.correction_status) then
    select * into selected_rate
    from public.corrector_rates r
    where r.corrector_id = new.corrector_id
      and r.effective_at <= coalesce(new.completed_at, now())
    order by r.effective_at desc, r.created_at desc
    limit 1;

    if selected_rate.id is null then
      raise exception 'Não existe tarifa vigente para este corretor.';
    end if;

    insert into public.corrector_earnings
      (correction_id, corrector_id, rate_id, amount_snapshot, currency, earned_at)
    values
      (new.id, new.corrector_id, selected_rate.id, selected_rate.amount,
       selected_rate.currency, coalesce(new.completed_at, now()));
  end if;
  return new;
end;
$$;

create trigger corrector_profiles_set_updated_at
before update on public.corrector_profiles
for each row execute function public.set_updated_at();
create trigger essays_set_updated_at
before update on public.essays
for each row execute function public.set_updated_at();
create trigger essay_corrections_set_updated_at
before update on public.essay_corrections
for each row execute function public.set_updated_at();
create trigger essay_correction_earning_after_write
after insert or update of status on public.essay_corrections
for each row execute function public.create_corrector_earning();

-- Enable RLS.
alter table public.essay_prompts enable row level security;
alter table public.essay_rubrics enable row level security;
alter table public.rubric_criteria enable row level security;
alter table public.corrector_profiles enable row level security;
alter table public.corrector_specialties enable row level security;
alter table public.corrector_specialty_links enable row level security;
alter table public.essays enable row level security;
alter table public.essay_assignments enable row level security;
alter table public.essay_corrections enable row level security;
alter table public.corrector_rates enable row level security;
alter table public.corrector_earnings enable row level security;

-- Prompts and rubrics: admins/instructors manage; enrolled students read published course content.
create policy "essay_prompts_read_authorized"
on public.essay_prompts for select to authenticated
using (
  public.is_admin()
  or (course_id is null and status = 'published'::public.publication_status)
  or public.is_active_course_instructor(course_id)
  or (course_id is not null and public.has_active_enrollment(course_id)
      and status = 'published'::public.publication_status)
);
create policy "essay_prompts_admin_instructor_insert"
on public.essay_prompts for insert to authenticated
with check (public.is_admin() or (course_id is not null and public.is_active_course_instructor(course_id)));
create policy "essay_prompts_admin_instructor_update"
on public.essay_prompts for update to authenticated
using (public.is_admin() or (course_id is not null and public.is_active_course_instructor(course_id)))
with check (public.is_admin() or (course_id is not null and public.is_active_course_instructor(course_id)));
create policy "essay_prompts_admin_delete"
on public.essay_prompts for delete to authenticated using (public.is_admin());

create policy "essay_rubrics_read_authorized"
on public.essay_rubrics for select to authenticated
using (
  public.is_admin()
  or (course_id is null and is_active)
  or public.is_active_course_instructor(course_id)
  or (course_id is not null and public.has_active_enrollment(course_id) and is_active)
);
create policy "essay_rubrics_admin_instructor_insert"
on public.essay_rubrics for insert to authenticated
with check (public.is_admin() or (course_id is not null and public.is_active_course_instructor(course_id)));
create policy "essay_rubrics_admin_instructor_update"
on public.essay_rubrics for update to authenticated
using (public.is_admin() or (course_id is not null and public.is_active_course_instructor(course_id)))
with check (public.is_admin() or (course_id is not null and public.is_active_course_instructor(course_id)));
create policy "essay_rubrics_admin_delete"
on public.essay_rubrics for delete to authenticated using (public.is_admin());

create policy "rubric_criteria_read_authorized"
on public.rubric_criteria for select to authenticated
using (exists (
  select 1 from public.essay_rubrics r
  where r.id = rubric_id and (
    public.is_admin()
    or (r.course_id is null and r.is_active)
    or public.is_active_course_instructor(r.course_id)
    or (r.course_id is not null and public.has_active_enrollment(r.course_id) and r.is_active)
  )
));
create policy "rubric_criteria_admin_instructor_insert"
on public.rubric_criteria for insert to authenticated
with check (exists (
  select 1 from public.essay_rubrics r
  where r.id = rubric_id and (
    public.is_admin() or (r.course_id is not null and public.is_active_course_instructor(r.course_id))
  )
));
create policy "rubric_criteria_admin_instructor_update"
on public.rubric_criteria for update to authenticated
using (exists (
  select 1 from public.essay_rubrics r
  where r.id = rubric_id and (
    public.is_admin() or (r.course_id is not null and public.is_active_course_instructor(r.course_id))
  )
))
with check (exists (
  select 1 from public.essay_rubrics r
  where r.id = rubric_id and (
    public.is_admin() or (r.course_id is not null and public.is_active_course_instructor(r.course_id))
  )
));
create policy "rubric_criteria_admin_delete"
on public.rubric_criteria for delete to authenticated using (public.is_admin());

-- Corrector directory: students see only available, active correctors and their specialties.
create policy "corrector_profiles_read_directory"
on public.corrector_profiles for select to authenticated
using (
  public.is_admin()
  or profile_id = (select auth.uid())
  or public.is_public_corrector(profile_id)
);

-- Expose only the basic profile row of correctors who opted into availability.
create policy "profiles_read_available_correctors"
on public.profiles for select to authenticated
using (public.is_public_corrector(id));
create policy "corrector_profiles_admin_insert"
on public.corrector_profiles for insert to authenticated
with check (public.is_admin() and exists (
  select 1 from public.profiles p
  where p.id = profile_id and p.role = 'corrector'::public.app_role
));
create policy "corrector_profiles_admin_update"
on public.corrector_profiles for update to authenticated
using (public.is_admin())
with check (public.is_admin());

create policy "corrector_specialties_read_active"
on public.corrector_specialties for select to authenticated
using (active or public.is_admin());
create policy "corrector_specialties_admin_insert"
on public.corrector_specialties for insert to authenticated with check (public.is_admin());
create policy "corrector_specialties_admin_update"
on public.corrector_specialties for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "corrector_specialties_admin_delete"
on public.corrector_specialties for delete to authenticated using (public.is_admin());

create policy "corrector_specialty_links_read"
on public.corrector_specialty_links for select to authenticated
using (
  public.is_admin()
  or corrector_id = (select auth.uid())
  or exists (
    select 1 from public.corrector_profiles cp
    where cp.profile_id = corrector_id and cp.is_available
  )
);
create policy "corrector_specialty_links_admin_insert"
on public.corrector_specialty_links for insert to authenticated
with check (public.is_admin());
create policy "corrector_specialty_links_admin_delete"
on public.corrector_specialty_links for delete to authenticated
using (public.is_admin());

-- Essays: student owns, admin oversees, corrector sees only assigned submissions.
create policy "essays_read_owner_admin_assigned_corrector"
on public.essays for select to authenticated
using (
  student_id = (select auth.uid())
  or public.is_admin()
  or public.is_assigned_corrector(id)
);
create policy "essays_student_insert_own"
on public.essays for insert to authenticated
with check (
  student_id = (select auth.uid())
  and exists (select 1 from public.profiles p where p.id = (select auth.uid())
              and p.role = 'student'::public.app_role)
  and (
    course_id is null
    or public.has_active_enrollment(course_id)
  )
);
create policy "essays_owner_update_draft"
on public.essays for update to authenticated
using (student_id = (select auth.uid()) and status in ('draft'::public.essay_status, 'returned'::public.essay_status))
with check (
  student_id = (select auth.uid())
  and status in ('draft'::public.essay_status, 'submitted'::public.essay_status, 'returned'::public.essay_status)
  and (course_id is null or public.has_active_enrollment(course_id))
);
create policy "essays_admin_update"
on public.essays for update to authenticated
using (public.is_admin()) with check (public.is_admin());
create policy "essays_admin_delete"
on public.essays for delete to authenticated using (public.is_admin());

-- Student selects an available corrector; admin can also create/manage assignments.
create policy "essay_assignments_read_participants"
on public.essay_assignments for select to authenticated
using (
  public.is_admin()
  or corrector_id = (select auth.uid())
  or public.is_essay_owner(essay_id)
);
create policy "essay_assignments_student_choose"
on public.essay_assignments for insert to authenticated
with check (
  public.is_essay_owner(essay_id)
  and status = 'active'::public.assignment_status
  and exists (
    select 1 from public.essays e
    where e.id = essay_id and e.status = 'submitted'::public.essay_status
  )
  and exists (
    select 1 from public.corrector_profiles cp
    join public.profiles p on p.id = cp.profile_id
    where cp.profile_id = corrector_id
      and cp.is_available = true
      and p.role = 'corrector'::public.app_role
  )
);
create policy "essay_assignments_admin_insert"
on public.essay_assignments for insert to authenticated
with check (public.is_admin());
create policy "essay_assignments_admin_update"
on public.essay_assignments for update to authenticated
using (public.is_admin()) with check (public.is_admin());
create policy "essay_assignments_admin_delete"
on public.essay_assignments for delete to authenticated using (public.is_admin());

-- Correctors may create/update corrections only for their active assignments.
create policy "essay_corrections_read_participants"
on public.essay_corrections for select to authenticated
using (
  public.is_admin()
  or corrector_id = (select auth.uid())
  or public.is_essay_owner(essay_id)
);
create policy "essay_corrections_corrector_insert"
on public.essay_corrections for insert to authenticated
with check (
  corrector_id = (select auth.uid())
  and exists (
    select 1 from public.essay_assignments a
    where a.id = assignment_id
      and a.essay_id = public.essay_corrections.essay_id
      and a.corrector_id = (select auth.uid())
      and a.status = 'active'::public.assignment_status
  )
);
create policy "essay_corrections_corrector_update"
on public.essay_corrections for update to authenticated
using (
  corrector_id = (select auth.uid())
  and exists (
    select 1 from public.essay_assignments a
    where a.id = assignment_id
      and a.corrector_id = (select auth.uid())
      and a.status = 'active'::public.assignment_status
  )
)
with check (
  corrector_id = (select auth.uid())
  and exists (
    select 1 from public.essay_assignments a
    where a.id = assignment_id
      and a.essay_id = public.essay_corrections.essay_id
      and a.corrector_id = (select auth.uid())
      and a.status = 'active'::public.assignment_status
  )
);
create policy "essay_corrections_admin_update"
on public.essay_corrections for update to authenticated
using (public.is_admin()) with check (public.is_admin());
create policy "essay_corrections_admin_delete"
on public.essay_corrections for delete to authenticated using (public.is_admin());

-- Rates and earnings are private to admins; correctors can read their own earnings.
create policy "corrector_rates_admin_all"
on public.corrector_rates for all to authenticated
using (public.is_admin()) with check (public.is_admin());
create policy "corrector_earnings_read_owner_admin"
on public.corrector_earnings for select to authenticated
using (public.is_admin() or corrector_id = (select auth.uid()));
-- Earnings are immutable snapshots; corrections to accounting must be separate ledger entries.

-- API privileges. RLS remains the row-level security boundary.
grant usage on schema public to authenticated;
grant select, insert, update, delete on
  public.essay_prompts, public.essay_rubrics, public.rubric_criteria,
  public.corrector_profiles, public.corrector_specialties, public.corrector_specialty_links,
  public.essays, public.essay_assignments, public.essay_corrections,
  public.corrector_rates, public.corrector_earnings
to authenticated;
grant execute on function public.is_assigned_corrector(uuid) to authenticated;
grant execute on function public.is_essay_owner(uuid) to authenticated;
grant execute on function public.is_public_corrector(uuid) to authenticated;
grant execute on function public.admin_set_profile_role(uuid, public.app_role) to authenticated;
revoke all on function public.is_assigned_corrector(uuid) from public, anon;
revoke all on function public.is_essay_owner(uuid) from public, anon;
revoke all on function public.is_public_corrector(uuid) from public, anon;
revoke all on function public.admin_set_profile_role(uuid, public.app_role) from public, anon;
grant usage, select on all sequences in schema public to authenticated;

-- Private essay upload bucket: student path {student_id}/{essay_id}/{filename}.
create policy "essay_submission_storage_read_participants"
on storage.objects for select to authenticated
using (
  bucket_id = 'essay-submissions'
  and exists (
    select 1 from public.essays e
    where e.storage_path = storage.objects.name
      and (
        e.student_id = (select auth.uid())
        or public.is_admin()
        or public.is_assigned_corrector(e.id)
      )
  )
);
create policy "essay_submission_storage_insert_owner"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'essay-submissions'
  and split_part(name, '/', 1) = (select auth.uid())::text
);
create policy "essay_submission_storage_update_owner_admin"
on storage.objects for update to authenticated
using (
  bucket_id = 'essay-submissions'
  and (
    public.is_admin()
    or split_part(name, '/', 1) = (select auth.uid())::text
  )
)
with check (
  bucket_id = 'essay-submissions'
  and (
    public.is_admin()
    or split_part(name, '/', 1) = (select auth.uid())::text
  )
);
create policy "essay_submission_storage_delete_admin"
on storage.objects for delete to authenticated
using (bucket_id = 'essay-submissions' and public.is_admin());

-- Correction files path {essay_id}/{correction_id}/{filename}; visible to participants.
create policy "essay_correction_storage_read_participants"
on storage.objects for select to authenticated
using (
  bucket_id = 'essay-corrections'
  and exists (
    select 1 from public.essay_corrections c
    where c.correction_storage_path = storage.objects.name
      and (
        public.is_admin()
        or c.corrector_id = (select auth.uid())
        or public.is_essay_owner(c.essay_id)
      )
  )
);
create policy "essay_correction_storage_insert_assigned_corrector"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'essay-corrections'
  and exists (
    select 1 from public.essay_corrections c
    where c.corrector_id = (select auth.uid())
      and c.correction_storage_path = storage.objects.name
      and public.is_assigned_corrector(c.essay_id)
  )
);
create policy "essay_correction_storage_update_corrector_admin"
on storage.objects for update to authenticated
using (
  bucket_id = 'essay-corrections'
  and exists (
    select 1 from public.essay_corrections c
    where c.correction_storage_path = storage.objects.name
      and (public.is_admin() or c.corrector_id = (select auth.uid()))
  )
)
with check (
  bucket_id = 'essay-corrections'
  and exists (
    select 1 from public.essay_corrections c
    where c.correction_storage_path = storage.objects.name
      and (public.is_admin() or c.corrector_id = (select auth.uid()))
  )
);
create policy "essay_correction_storage_delete_admin"
on storage.objects for delete to authenticated
using (bucket_id = 'essay-corrections' and public.is_admin());

commit;
