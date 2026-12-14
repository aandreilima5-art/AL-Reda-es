-- Permite combinar o acesso a um curso com qualquer uma das quatro carteiras de créditos.
-- A liberação dos créditos já é feita pelos snapshots e fluxos de pagamento existentes;
-- a matrícula no curso continua sendo feita pelo gatilho de pagamento aprovado.
begin;

alter table public.billing_products
  drop constraint if exists billing_products_target_and_terms_check;

alter table public.billing_products
  add constraint billing_products_target_and_terms_check check (
    (product_type = 'essay_subscription'
      and course_id is null and bundle_id is null
      and essay_credits > 0 and monitoring_credits = 0
      and mentorship_credits = 0 and accompaniment_credits = 0
      and interval_unit is not null)
    or
    (product_type = 'essay_credit_pack'
      and course_id is null and bundle_id is null
      and essay_credits >= 0 and monitoring_credits >= 0
      and mentorship_credits >= 0 and accompaniment_credits >= 0
      and essay_credits + monitoring_credits + mentorship_credits + accompaniment_credits > 0
      and interval_unit is null)
    or
    (product_type = 'mentorship_credit_pack'
      and course_id is null and bundle_id is null
      and essay_credits = 0 and monitoring_credits = 0
      and mentorship_credits > 0 and accompaniment_credits = 0
      and interval_unit is null)
    or
    (product_type = 'course_subscription'
      and course_id is not null and bundle_id is null
      and essay_credits >= 0 and monitoring_credits >= 0
      and mentorship_credits >= 0 and accompaniment_credits >= 0
      and interval_unit is not null)
    or
    (product_type = 'course_bundle'
      and course_id is null and bundle_id is not null
      and essay_credits = 0 and monitoring_credits = 0
      and mentorship_credits = 0 and accompaniment_credits = 0
      and interval_unit is not null)
  );

commit;
