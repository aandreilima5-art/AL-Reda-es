begin;
create table public.qb_question_reports (
 id uuid primary key default gen_random_uuid(),
 question_id uuid not null references public.qb_questions(id) on delete restrict,
 reporter_id uuid not null references public.profiles(id) on delete cascade,
 reason text not null check(reason in ('gabarito','enunciado','alternativas','imagem','classificacao','outro')),
 description text not null default '' check(char_length(description)<=2000),
 status text not null default 'pending' check(status in ('pending','reviewed','resolved','dismissed')),
 monitor_note text not null default '' check(char_length(monitor_note)<=2000),
 admin_note text not null default '' check(char_length(admin_note)<=2000),
 reviewed_by uuid references public.profiles(id) on delete set null,
 reviewed_at timestamptz,
 closed_by uuid references public.profiles(id) on delete set null,
 closed_at timestamptz,
 created_at timestamptz not null default now()
);
create unique index qb_question_reports_open_unique on public.qb_question_reports(question_id,reporter_id) where status in ('pending','reviewed');
create index qb_question_reports_question on public.qb_question_reports(question_id);
create index qb_question_reports_reporter_created on public.qb_question_reports(reporter_id,created_at desc);
create index qb_question_reports_status_created on public.qb_question_reports(status,created_at desc);
alter table public.qb_question_reports enable row level security;
revoke all on table public.qb_question_reports from public,anon,authenticated;

-- Reports are created only by an authenticated student, for a published question
-- or one in their own run snapshot. No client-supplied subject or monitor ID.
create function public.qb_report_question(p_question uuid,p_reason text,p_description text default '') returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); v_id uuid; v_description text:=btrim(coalesce(p_description,''));
begin
 if actor is null or not exists(select 1 from public.profiles p where p.id=actor and p.role='student') then raise exception 'Acesso exclusivo de alunos.'; end if;
 if p_reason is null or p_reason not in ('gabarito','enunciado','alternativas','imagem','classificacao','outro') or char_length(v_description)>2000 or (p_reason='outro' and v_description='') then raise exception 'Informe um motivo válido.'; end if;
 if not exists(select 1 from public.qb_questions q where q.id=p_question and (q.status='published' or exists(select 1 from public.qb_runs r where r.user_id=actor and r.snapshot @> jsonb_build_array(jsonb_build_object('id',q.id::text))))) then raise exception 'Questão indisponível.'; end if;
 if exists(select 1 from public.qb_question_reports r where r.reporter_id=actor and r.question_id=p_question and r.status in ('pending','reviewed')) then return jsonb_build_object('duplicate',true); end if;
 if (select count(*) from public.qb_question_reports r where r.reporter_id=actor and r.created_at>now()-interval '1 day')>=30 then raise exception 'Limite diário de relatos atingido. Tente amanhã.'; end if;
 insert into public.qb_question_reports(question_id,reporter_id,reason,description) values(p_question,actor,p_reason,v_description)
 on conflict(question_id,reporter_id) where status in ('pending','reviewed') do nothing returning id into v_id;
 return jsonb_build_object('duplicate',v_id is null);
end; $$;

-- Shared inbox: admin sees all; active monitors see only assigned disciplines.
-- No student identity is returned to monitors; answer keys never go to students.
create function public.qb_report_inbox(p_status text default 'open',p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare admin boolean:=coalesce(public.is_admin(),false); scope uuid[]:=public.qb_monitor_subject_scope(); result jsonb;
begin
 if auth.uid() is null or (not admin and not exists(select 1 from public.interactive_monitor_profiles m where m.profile_id=auth.uid() and m.is_enabled)) then raise exception 'Acesso restrito.'; end if;
 if p_status not in ('open','closed','all') then raise exception 'Filtro inválido.'; end if;
 with visible as (
  select r.id,r.question_id,r.reason,r.description,r.status,r.monitor_note,r.admin_note,r.created_at,r.reviewed_at,r.closed_at,
   case when admin then p.full_name else null end reporter_name,
   d.name subject_name,q.stem,q.options,q.correct_index,q.kind,q.annulled,q.source_reference,q.media_path,
   (select count(*) from public.interactive_monitor_subjects ms join public.interactive_monitor_profiles mp on mp.profile_id=ms.monitor_id and mp.is_enabled where ms.subject_id=q.subject_id) monitor_count
  from public.qb_question_reports r join public.qb_questions q on q.id=r.question_id
  join public.private_lesson_subjects d on d.id=q.subject_id left join public.profiles p on p.id=r.reporter_id
  where admin or q.subject_id=any(scope)
 ), page as (
  select * from visible where p_status='all' or (p_status='open' and status in ('pending','reviewed')) or (p_status='closed' and status in ('resolved','dismissed'))
  order by created_at desc,id limit 31 offset greatest(0,least(100000,coalesce(p_offset,0)))
 )
 select jsonb_build_object('open_count',(select count(*) from visible where status in ('pending','reviewed')),'rows',coalesce((select jsonb_agg(to_jsonb(page) order by created_at desc,id) from page),'[]'::jsonb)) into result;
 return result;
end; $$;

create function public.qb_report_review(p_report uuid,p_action text,p_note text default '') returns void
language plpgsql security definer set search_path='' as $$
declare admin boolean:=coalesce(public.is_admin(),false); subject uuid; current_status text; note text:=btrim(coalesce(p_note,''));
begin
 if auth.uid() is null or length(note)>2000 then raise exception 'Acesso restrito ou nota inválida.'; end if;
 select q.subject_id,r.status into subject,current_status from public.qb_question_reports r join public.qb_questions q on q.id=r.question_id where r.id=p_report for update of r;
 if not found or (not admin and not (subject=any(public.qb_monitor_subject_scope()))) then raise exception 'Relato indisponível.'; end if;
 if current_status not in ('pending','reviewed') then raise exception 'Relato já encerrado.'; end if;
 if p_action='reviewed' then
  if note='' then raise exception 'Informe sua análise.'; end if;
  update public.qb_question_reports set status='reviewed',monitor_note=note,reviewed_by=auth.uid(),reviewed_at=now() where id=p_report;
 elsif admin and p_action in ('resolved','dismissed') then
  update public.qb_question_reports set status=p_action,admin_note=note,closed_by=auth.uid(),closed_at=now() where id=p_report;
 else raise exception 'Apenas a administração encerra relatos.'; end if;
end; $$;
revoke all on function public.qb_report_question(uuid,text,text), public.qb_report_inbox(text,integer), public.qb_report_review(uuid,text,text) from public,anon,authenticated;
grant execute on function public.qb_report_question(uuid,text,text), public.qb_report_inbox(text,integer), public.qb_report_review(uuid,text,text) to authenticated;
notify pgrst,'reload schema';
commit;
