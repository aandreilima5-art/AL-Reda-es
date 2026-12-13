-- Adiciona o papel de mentor sem alterar os papéis existentes.
-- Execute este arquivo e confirme sucesso antes de executar a próxima migration.
alter type public.app_role add value if not exists 'mentor';
