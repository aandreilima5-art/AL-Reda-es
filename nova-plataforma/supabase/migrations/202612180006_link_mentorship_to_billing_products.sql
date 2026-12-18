-- Connect mentorship enrollments to the single source of truth: billing_products.
begin;

alter table public.mentorship_enrollments
  add column if not exists billing_product_id uuid
  references public.billing_products(id) on delete set null;

create index if not exists mentorship_enrollments_billing_product_idx
  on public.mentorship_enrollments(billing_product_id)
  where billing_product_id is not null;

-- Preserve the product association for enrollments that were created from a paid billing payment.
update public.mentorship_enrollments e
set billing_product_id = bp.product_id
from public.billing_payments bp
where e.billing_payment_id = bp.id
  and e.billing_product_id is null;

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
    student_id, mentor_id, status, billing_payment_id, billing_product_id,
    created_by, starts_at
  ) values (
    new.student_id,
    current_mentor,
    case when current_mentor is null then 'pending' else 'active' end,
    new.id,
    new.product_id,
    new.student_id,
    case when current_mentor is null then null else coalesce(new.paid_at, now()) end
  )
  on conflict (billing_payment_id) where billing_payment_id is not null
  do nothing;

  return new;
end;
$$;

commit;
