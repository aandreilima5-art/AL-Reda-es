-- Permite que contas recém-criadas resgatem bolsas integrais pelo fluxo PIX.
-- O cadastro cria perfis como "account"; a bolsa de 100% deve promovê-los a aluno.
begin;

do $migration$
declare
  function_definition text;
  old_role_check text := 'p.role = ''student''::public.app_role';
  new_role_check text := 'p.role in (''account''::public.app_role, ''student''::public.app_role)';
  scholarship_marker text := '  -- Bolsa de 100%: concede os créditos em uma única transação, sem PIX.';
  scholarship_replacement text := '  -- Bolsa de 100%: concede os créditos em uma única transação, sem PIX.
  update public.profiles
  set role = ''student''::public.app_role
  where id = current_user_id and role = ''account''::public.app_role;';
begin
  function_definition := pg_catalog.pg_get_functiondef(
    'public.submit_manual_pix_payment(uuid,text,text)'::pg_catalog.regprocedure
  );

  if pg_catalog.position(old_role_check in function_definition) = 0 then
    raise exception 'Não foi possível localizar a validação de perfil esperada em submit_manual_pix_payment.';
  end if;
  if pg_catalog.position(scholarship_marker in function_definition) = 0 then
    raise exception 'Não foi possível localizar o fluxo de bolsa integral em submit_manual_pix_payment.';
  end if;

  function_definition := pg_catalog.replace(function_definition, old_role_check, new_role_check);
  function_definition := pg_catalog.replace(function_definition, scholarship_marker, scholarship_replacement);
  execute function_definition;
end;
$migration$;

commit;
