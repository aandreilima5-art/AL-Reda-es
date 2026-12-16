begin;

create table if not exists public.billing_product_courses (
  product_id uuid not null references public.billing_products(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (product_id, course_id)
);

alter table public.billing_product_courses enable row level security;

drop policy if exists "Public can read product course associations" on public.billing_product_courses;
create policy "Public can read product course associations"
on public.billing_product_courses for select
to anon, authenticated
using (true);

drop policy if exists "Admins can manage product course associations" on public.billing_product_courses;
create policy "Admins can manage product course associations"
on public.billing_product_courses for all
to authenticated
using (exists (
  select 1 from public.profiles p
  where p.id = auth.uid() and p.role = 'admin'
))
with check (exists (
  select 1 from public.profiles p
  where p.id = auth.uid() and p.role = 'admin'
));

-- Preserve associations already stored on the product itself.
insert into public.billing_product_courses (product_id, course_id)
select id, course_id
from public.billing_products
where course_id is not null
on conflict do nothing;

-- Recover associations represented by actual course enrollments.
insert into public.billing_product_courses (product_id, course_id)
select distinct ce.plan_id, ce.course_id
from public.course_enrollments ce
join public.billing_products bp on bp.id = ce.plan_id
where ce.plan_id is not null
on conflict do nothing;

commit;
