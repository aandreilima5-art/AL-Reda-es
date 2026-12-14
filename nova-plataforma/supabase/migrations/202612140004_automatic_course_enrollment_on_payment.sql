-- Matricula automaticamente o aluno no curso vinculado ao produto quando o pagamento for aprovado.
-- Também cobre bolsas integrais aplicadas por cupom de 100%.
begin;

create or replace function public.enroll_student_for_paid_course_product(
  target_student_id uuid,
  target_product_id uuid,
  target_note text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  selected_product public.billing_products%rowtype;
  target_course record;
begin
  select * into selected_product
  from public.billing_products
  where id = target_product_id;

  if not found then
    raise exception 'Produto vinculado ao pagamento não foi encontrado.';
  end if;

  if selected_product.product_type = 'course_subscription'::public.billing_product_kind
     and selected_product.course_id is not null then
    insert into public.course_enrollments (
      course_id, student_id, status, starts_at, ends_at, plan_id,
      enrollment_source, admin_note, created_by
    ) values (
      selected_product.course_id, target_student_id, 'active'::public.enrollment_status,
      now(), null, selected_product.id, 'other',
      coalesce(target_note, 'Matrícula automática após confirmação do pagamento.'),
      null
    )
    on conflict (course_id, student_id) where status = 'active'
    do update set
      plan_id = excluded.plan_id,
      enrollment_source = 'other',
      admin_note = excluded.admin_note,
      updated_at = now();

  elsif selected_product.product_type = 'course_bundle'::public.billing_product_kind
        and selected_product.bundle_id is not null then
    for target_course in
      select bi.course_id
      from public.course_bundle_items bi
      where bi.bundle_id = selected_product.bundle_id
    loop
      insert into public.course_enrollments (
        course_id, student_id, status, starts_at, ends_at, plan_id,
        enrollment_source, admin_note, created_by
      ) values (
        target_course.course_id, target_student_id, 'active'::public.enrollment_status,
        now(), null, selected_product.id, 'other',
        coalesce(target_note, 'Matrícula automática após confirmação do pagamento.'),
        null
      )
      on conflict (course_id, student_id) where status = 'active'
      do update set
        plan_id = excluded.plan_id,
        enrollment_source = 'other',
        admin_note = excluded.admin_note,
        updated_at = now();
    end loop;
  end if;
end;
$$;

create or replace function public.auto_enroll_after_billing_payment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'paid'::public.billing_payment_status
     and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    perform public.enroll_student_for_paid_course_product(
      new.student_id,
      new.product_id,
      'Matrícula automática pelo pagamento ' || new.id::text
    );
  end if;
  return new;
end;
$$;

drop trigger if exists billing_payment_auto_course_enrollment on public.billing_payments;
create trigger billing_payment_auto_course_enrollment
after insert or update of status on public.billing_payments
for each row execute function public.auto_enroll_after_billing_payment();

create or replace function public.auto_enroll_after_full_scholarship()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'paid' then
    perform public.enroll_student_for_paid_course_product(
      new.student_id,
      new.product_id,
      'Matrícula automática por bolsa integral (' || new.code_snapshot || ').'
    );
  end if;
  return new;
end;
$$;

drop trigger if exists coupon_redemption_auto_course_enrollment on public.discount_coupon_redemptions;
create trigger coupon_redemption_auto_course_enrollment
after insert or update of status on public.discount_coupon_redemptions
for each row execute function public.auto_enroll_after_full_scholarship();

revoke all on function public.enroll_student_for_paid_course_product(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.auto_enroll_after_billing_payment() from public, anon, authenticated;
revoke all on function public.auto_enroll_after_full_scholarship() from public, anon, authenticated;

commit;
