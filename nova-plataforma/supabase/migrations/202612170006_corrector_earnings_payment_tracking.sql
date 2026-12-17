-- Controle administrativo de pagamentos da remuneração dos corretores.
begin;

alter table public.corrector_earnings
  add column if not exists paid_at timestamptz,
  add column if not exists paid_by uuid references public.profiles(id) on delete set null,
  add column if not exists payment_reference text,
  add column if not exists payment_notes text;

alter table public.corrector_earnings
  drop constraint if exists corrector_earnings_paid_fields_check;
alter table public.corrector_earnings
  add constraint corrector_earnings_paid_fields_check
  check (paid_at is null or paid_by is not null);

drop policy if exists corrector_earnings_admin_update on public.corrector_earnings;
create policy corrector_earnings_admin_update
on public.corrector_earnings for update to authenticated
using (public.is_admin())
with check (public.is_admin());

grant update on public.corrector_earnings to authenticated;

commit;
