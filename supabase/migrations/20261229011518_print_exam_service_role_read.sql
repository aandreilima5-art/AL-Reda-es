-- PDF generation: column-limited server-side reads only; no public grants.
grant select (id,title,question_ids,target_student,source_simulado_id) on public.qb_exams to service_role;
grant select (id,exam_id,user_id) on public.qb_runs to service_role;
grant select (id,title,question_count,questions,original_start,alternatives,published) on public.simulado_exams to service_role;
