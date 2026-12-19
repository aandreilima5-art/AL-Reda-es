begin;

-- corrector_profiles usa is_available (não existe is_enabled).
-- A permissão para atuar como monitor interativo depende do papel corrector
-- e da existência do perfil profissional, não da disponibilidade para receber correções.
drop policy if exists interactive_sessions_insert_monitor on public.interactive_monitoring_sessions;
create policy interactive_sessions_insert_monitor
on public.interactive_monitoring_sessions
for insert to authenticated
with check (
  created_by = (select auth.uid())
  and exists (
    select 1
    from public.profiles p
    join public.corrector_profiles cp on cp.profile_id = p.id
    where p.id = (select auth.uid())
      and p.role = 'corrector'::public.app_role
  )
);

-- Corrige também a validação feita pelas ações do servidor, que consultam
-- a existência do perfil profissional e o papel do usuário.

-- Preserva o tipo de produto mentorship_credit_pack, aceito pela regra comercial
-- anterior e necessário para planos de mentoria já existentes.
alter table public.billing_products
  drop constraint if exists billing_products_target_and_terms_check;

alter table public.billing_products
  add constraint billing_products_target_and_terms_check check (
    (
      product_type = 'essay_subscription'
      and course_id is null and bundle_id is null
      and essay_credits > 0 and monitoring_credits = 0
      and mentorship_credits = 0 and accompaniment_credits = 0
      and private_lesson_credits = 0 and interactive_monitoring_credits = 0
      and interval_unit is not null
    )
    or (
      product_type = 'essay_credit_pack'
      and course_id is null and bundle_id is null
      and essay_credits >= 0 and monitoring_credits >= 0
      and mentorship_credits >= 0 and accompaniment_credits >= 0
      and private_lesson_credits >= 0 and interactive_monitoring_credits >= 0
      and essay_credits + monitoring_credits + mentorship_credits
        + accompaniment_credits + private_lesson_credits
        + interactive_monitoring_credits > 0
      and interval_unit is null
    )
    or (
      product_type = 'mentorship_credit_pack'
      and course_id is null and bundle_id is null
      and essay_credits = 0 and monitoring_credits = 0
      and mentorship_credits > 0 and accompaniment_credits = 0
      and private_lesson_credits = 0 and interactive_monitoring_credits = 0
      and interval_unit is null
    )
    or (
      product_type = 'course_subscription'
      and course_id is not null and bundle_id is null
      and essay_credits >= 0 and monitoring_credits >= 0
      and mentorship_credits >= 0 and accompaniment_credits >= 0
      and private_lesson_credits >= 0 and interactive_monitoring_credits >= 0
      and interval_unit is not null
    )
    or (
      product_type = 'course_bundle'
      and course_id is null and bundle_id is not null
      and essay_credits = 0 and monitoring_credits = 0
      and mentorship_credits = 0 and accompaniment_credits = 0
      and private_lesson_credits = 0 and interactive_monitoring_credits = 0
      and interval_unit is not null
    )
  );

-- O monitor pode identificar somente alunos que enviaram perguntas às suas sessões.
drop policy if exists profiles_read_interactive_question_students on public.profiles;
create policy profiles_read_interactive_question_students
on public.profiles
for select to authenticated
using (
  exists (
    select 1
    from public.interactive_monitoring_questions q
    join public.interactive_monitoring_sessions s on s.id = q.session_id
    where q.student_id = profiles.id
      and s.created_by = (select auth.uid())
  )
  or public.is_admin()
);

-- O aluno pode visualizar o nome do monitor responsável por uma sessão agendada.
drop policy if exists profiles_read_interactive_session_monitors on public.profiles;
create policy profiles_read_interactive_session_monitors
on public.profiles
for select to authenticated
using (
  exists (
    select 1
    from public.interactive_monitoring_sessions s
    where s.created_by = profiles.id
      and s.status = 'scheduled'
  )
);

commit;
