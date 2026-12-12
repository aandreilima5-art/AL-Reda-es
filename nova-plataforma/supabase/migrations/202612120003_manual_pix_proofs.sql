-- Manual Pix proof-of-payment workflow.
begin;

alter table public.billing_payments
  add column if not exists receipt_path text;

create table if not exists public.billing_payment_settings (
  id boolean primary key default true check (id = true),
  pix_key text,
  pix_key_type text,
  pix_holder text,
  pix_bank text,
  payment_instructions text,
  updated_at timestamptz not null default now()
);
insert into public.billing_payment_settings (id)
values (true) on conflict (id) do nothing;

alter table public.billing_payment_settings enable row level security;
create policy "billing_payment_settings_public_read"
on public.billing_payment_settings for select to anon, authenticated using (true);
create policy "billing_payment_settings_admin_update"
on public.billing_payment_settings for update to authenticated
using (public.is_admin()) with check (public.is_admin());
grant select on public.billing_payment_settings to anon, authenticated;
grant update on public.billing_payment_settings to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('pix-proofs', 'pix-proofs', false, 5242880,
  array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do update set
  public = false,
  file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg','image/png','image/webp','application/pdf'];

create policy "pix_proofs_student_upload_own"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'pix-proofs'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);
create policy "pix_proofs_student_or_admin_read"
on storage.objects for select to authenticated
using (
  bucket_id = 'pix-proofs'
  and (
    (storage.foldername(name))[1] = (select auth.uid())::text
    or public.is_admin()
  )
);

create or replace function public.submit_manual_pix_payment(
  target_product_id uuid,
  target_receipt_path text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  created_payment_id uuid;
begin
  if current_user_id is null then
    raise exception 'Entre na sua conta para enviar o comprovante.';
  end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = current_user_id
      and p.role = 'student'::public.app_role
  ) then
    raise exception 'Apenas contas de aluno podem solicitar a compra.';
  end if;
  if target_receipt_path is null
     or split_part(target_receipt_path, '/', 1) <> current_user_id::text
     or length(target_receipt_path) > 500
     or not exists (
       select 1 from storage.objects o
       where o.bucket_id = 'pix-proofs' and o.name = target_receipt_path
     ) then
    raise exception 'Comprovante inválido ou não encontrado.';
  end if;

  insert into public.billing_payments (
    student_id, product_id, provider, status, amount, currency,
    product_title_snapshot, product_type_snapshot, essay_credits_snapshot,
    receipt_path
  )
  select current_user_id, p.id, 'manual_pix',
    'pending'::public.billing_payment_status, p.price, p.currency,
    p.title, p.product_type, p.essay_credits, target_receipt_path
  from public.billing_products p
  where p.id = target_product_id and p.is_active = true
  returning id into created_payment_id;

  if created_payment_id is null then
    raise exception 'Plano não encontrado ou indisponível.';
  end if;
  return created_payment_id;
end;
$$;

create or replace function public.reject_manual_pix_payment(target_payment_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Apenas administradores podem recusar pagamentos.';
  end if;
  update public.billing_payments
  set status = 'cancelled'::public.billing_payment_status
  where id = target_payment_id
    and provider = 'manual_pix'
    and status = 'pending'::public.billing_payment_status;
  if not found then
    raise exception 'Pagamento não encontrado ou já processado.';
  end if;
end;
$$;

revoke all on function public.submit_manual_pix_payment(uuid, text) from public, anon;
grant execute on function public.submit_manual_pix_payment(uuid, text) to authenticated;
revoke all on function public.reject_manual_pix_payment(uuid) from public, anon;
grant execute on function public.reject_manual_pix_payment(uuid) to authenticated;

commit;
