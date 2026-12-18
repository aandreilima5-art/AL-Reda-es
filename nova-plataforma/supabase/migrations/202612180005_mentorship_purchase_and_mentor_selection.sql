-- Matrícula automática após confirmação e escolha posterior do mentor.
begin;

alter table public.mentorship_enrollments
  add column if not exists billing_payment_id uuid references public.billing_payments(id) on delete set null;

create unique index if not exists mentorship_enrollments_billing_payment_uidx
  on public.mentorship_enrollments(billing_payment_id)
  where billing_payment_id is not null;

create table if not exists public.mentor_public_profiles (
  mentor_id uuid primary key references public.mentor_profiles(profile_id) on delete cascade,
  display_name text not null,
  photo_url text,
  headline text,
  age integer check (age is null or age between 18 and 100),
  education text,
  trajectory text,
  subjects text,
  teaching_style text,
  interests text,
  favorite_music text,
  hobbies text,
  updated_at timestamptz not null default now()
);

alter table public.mentor_public_profiles enable row level security;
create or replace function public.is_enabled_mentor(target_mentor_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $
  select exists (
    select 1 from public.mentor_profiles mp
    where mp.profile_id = target_mentor_id and mp.is_enabled = true
  );
$;
revoke all on function public.is_enabled_mentor(uuid) from public, anon;
grant execute on function public.is_enabled_mentor(uuid) to authenticated;

drop policy if exists "Public can read enabled mentor profiles" on public.mentor_public_profiles;
create policy "Public can read enabled mentor profiles"
on public.mentor_public_profiles for select to authenticated
using (public.is_enabled_mentor(mentor_id));
drop policy if exists "Mentors manage own public profile" on public.mentor_public_profiles;
create policy "Mentors manage own public profile"
on public.mentor_public_profiles for all to authenticated
using (mentor_id = (select auth.uid()) and exists (
  select 1 from public.mentor_profiles mp
  where mp.profile_id = mentor_id and mp.is_enabled = true
))
with check (mentor_id = (select auth.uid()) and exists (
  select 1 from public.mentor_profiles mp
  where mp.profile_id = mentor_id and mp.is_enabled = true
));
grant select, insert, update on public.mentor_public_profiles to authenticated;

create or replace function public.create_mentorship_enrollment_after_payment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_mentor uuid;
begin
  if new.status <> 'paid'::public.billing_payment_status
     or coalesce(new.mentorship_credits_snapshot, 0) <= 0 then
    return new;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(new.student_id::text, 8719)
  );

  select e.mentor_id into current_mentor
  from public.mentorship_enrollments e
  where e.student_id = new.student_id
    and e.status = 'active'
    and e.mentor_id is not null
  order by e.created_at desc
  limit 1;

  insert into public.mentorship_enrollments (
    student_id, mentor_id, status, billing_payment_id, created_by,
    starts_at
  ) values (
    new.student_id,
    current_mentor,
    case when current_mentor is null then 'pending' else 'active' end,
    new.id,
    new.student_id,
    case when current_mentor is null then null else coalesce(new.paid_at, now()) end
  )
  on conflict (billing_payment_id) where billing_payment_id is not null
  do nothing;

  return new;
end;
$$;

drop trigger if exists billing_payment_create_mentorship_enrollment on public.billing_payments;
create trigger billing_payment_create_mentorship_enrollment
after insert or update of status on public.billing_payments
for each row
when (new.status = 'paid'::public.billing_payment_status and coalesce(new.mentorship_credits_snapshot,0) > 0)
execute function public.create_mentorship_enrollment_after_payment();

create or replace function public.student_select_mentorship_mentor(
  target_enrollment_id uuid,
  target_mentor_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  student uuid := (select auth.uid());
  selected_enrollment uuid;
begin
  if student is null then
    raise exception 'Faça login para escolher seu mentor.';
  end if;
  if not exists (
    select 1 from public.mentor_profiles mp
    where mp.profile_id = target_mentor_id and mp.is_enabled = true
  ) or not exists (
    select 1 from public.mentor_public_profiles mpp
    where mpp.mentor_id = target_mentor_id
  ) then
    raise exception 'Este mentor não está disponível para escolha.';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(student::text, 8719)
  );

  if exists (
    select 1 from public.mentorship_enrollments e
    where e.student_id = student and e.status = 'active'
      and e.mentor_id is not null
  ) then
    raise exception 'Você já possui um mentor vinculado. Solicite à equipe uma alteração, se necessário.';
  end if;

  select e.id into selected_enrollment
  from public.mentorship_enrollments e
  where e.id = target_enrollment_id
    and e.student_id = student
    and e.status = 'pending'
    and e.billing_payment_id is not null
  for update;

  if selected_enrollment is null then
    raise exception 'Matrícula pendente não encontrada.';
  end if;

  update public.mentorship_enrollments
  set mentor_id = target_mentor_id,
      status = 'active',
      starts_at = coalesce(starts_at, now()),
      updated_at = now()
  where student_id = student
    and status = 'pending'
    and billing_payment_id is not null;

  return selected_enrollment;
end;
$$;

revoke all on function public.student_select_mentorship_mentor(uuid,uuid) from public, anon;
grant execute on function public.student_select_mentorship_mentor(uuid,uuid) to authenticated;

commit;
