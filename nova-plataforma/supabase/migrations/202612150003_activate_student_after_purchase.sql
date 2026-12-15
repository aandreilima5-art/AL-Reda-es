-- Public registrations remain accounts until a payment is confirmed.
begin;

alter table public.profiles
  alter column role set default 'account'::public.app_role;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, role)
  values (
    new.id,
    nullif(new.raw_user_meta_data ->> 'full_name', ''),
    'account'::public.app_role
  );
  return new;
end;
$$;

-- Only a successfully paid billing payment activates the buyer as a student.
-- Existing admins, instructors, correctors, mentors and existing students are untouched.
create or replace function public.activate_student_after_paid_purchase()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'paid'::public.billing_payment_status
     and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    update public.profiles
    set role = 'student'::public.app_role
    where id = new.student_id
      and role = 'account'::public.app_role;
  end if;
  return new;
end;
$$;

drop trigger if exists billing_payment_activate_student on public.billing_payments;
create trigger billing_payment_activate_student
after insert or update of status on public.billing_payments
for each row execute function public.activate_student_after_paid_purchase();

revoke all on function public.activate_student_after_paid_purchase()
  from public, anon, authenticated;

commit;
