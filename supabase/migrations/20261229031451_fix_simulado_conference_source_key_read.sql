-- Permite apenas a leitura do vínculo da prova pelo backend da conferência.
grant select (source_key) on public.simulado_exams to service_role;
