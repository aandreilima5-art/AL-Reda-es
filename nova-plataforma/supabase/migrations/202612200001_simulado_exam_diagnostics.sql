begin;

-- Provas compartilhadas pela equipe, mapeadas uma vez e reutilizadas.
create table if not exists public.simulado_exams (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 1 and 180),
  question_count integer not null check (question_count between 1 and 300),
  alternatives text not null check (alternatives in ('ABCD','ABCDE')),
  questions jsonb not null default '[]'::jsonb check (jsonb_typeof(questions) = 'array'),
  published boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.simulado_diagnostics (
  booking_id uuid primary key references public.accompaniment_bookings(id) on delete cascade,
  exam_id uuid not null references public.simulado_exams(id) on delete restrict,
  student_id uuid not null references public.profiles(id) on delete restrict,
  monitor_id uuid not null references public.profiles(id) on delete restrict,
  exam_title text not null,
  question_count integer not null,
  correct_count integer not null,
  wrong_count integer not null,
  blank_count integer not null,
  annulled_count integer not null,
  groups jsonb not null,
  answers jsonb not null,
  notes text not null default '',
  updated_at timestamptz not null default now(),
  check (correct_count >= 0 and wrong_count >= 0 and blank_count >= 0 and annulled_count >= 0
    and correct_count + wrong_count + blank_count + annulled_count = question_count)
);
create index if not exists simulado_diagnostics_student_idx on public.simulado_diagnostics(student_id, updated_at desc);

alter table public.simulado_exams enable row level security;
alter table public.simulado_diagnostics enable row level security;
revoke all on public.simulado_exams, public.simulado_diagnostics from anon, authenticated;
grant select on public.simulado_exams, public.simulado_diagnostics to authenticated;

create or replace function public.can_manage_simulado_exams()
returns boolean language sql stable security definer set search_path = ''
as $$
  select auth.uid() is not null and (
    public.is_admin() or exists (
      select 1 from public.accompaniment_monitor_profiles m
      where m.profile_id = auth.uid() and m.is_enabled
    )
  );
$$;
revoke all on function public.can_manage_simulado_exams() from public, anon;
grant execute on function public.can_manage_simulado_exams() to authenticated;

drop policy if exists simulado_exams_staff_read on public.simulado_exams;
create policy simulado_exams_staff_read on public.simulado_exams
for select to authenticated using (public.can_manage_simulado_exams());

-- Mentores só leem diagnósticos de alunos sob seu acompanhamento ativo;
-- o arquivo original da prova/cartão-resposta permanece restrito.
create or replace function public.can_read_simulado_diagnostic(target_student uuid, target_monitor uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select auth.uid() is not null and (
    public.is_admin() or target_student = auth.uid()
    or (target_monitor = auth.uid() and exists (
      select 1 from public.accompaniment_monitor_profiles m
      where m.profile_id = auth.uid() and m.is_enabled))
    or exists (
      select 1 from public.mentorship_enrollments e
      where e.student_id = target_student and e.mentor_id = auth.uid() and e.status = 'active'
    )
  );
$$;
revoke all on function public.can_read_simulado_diagnostic(uuid,uuid) from public, anon;
grant execute on function public.can_read_simulado_diagnostic(uuid,uuid) to authenticated;
drop policy if exists simulado_diagnostics_participant_read on public.simulado_diagnostics;
create policy simulado_diagnostics_participant_read on public.simulado_diagnostics
for select to authenticated using (public.can_read_simulado_diagnostic(student_id,monitor_id));

create or replace function public.create_simulado_exam(target_title text, target_count integer, target_alternatives text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare new_id uuid;
begin
  if not public.can_manage_simulado_exams() then raise exception 'Acesso restrito à equipe de simulados.'; end if;
  insert into public.simulado_exams(title,question_count,alternatives,created_by)
  values (btrim(target_title),target_count,target_alternatives,auth.uid())
  returning id into new_id;
  return new_id;
end;
$$;

-- Cada questão deve ter número sequencial, disciplina, assunto, subassunto opcional
-- e gabarito oficial. X significa anulada; uma prova publicada não pode ser alterada.
create or replace function public.save_simulado_mapping(target_exam uuid, target_questions jsonb, publish_exam boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare exam public.simulado_exams%rowtype; item jsonb; idx integer := 0; cleaned jsonb := '[]'::jsonb;
discipline text; topic text; subtopic text; answer text;
begin
  if not public.can_manage_simulado_exams() then raise exception 'Acesso restrito à equipe de simulados.'; end if;
  select * into exam from public.simulado_exams where id = target_exam for update;
  if not found or exam.published then raise exception 'Prova não encontrada ou já publicada. Cadastre uma nova versão para alterações.'; end if;
  if jsonb_typeof(target_questions) is distinct from 'array' then raise exception 'Importe uma lista de questões.'; end if;
  if jsonb_array_length(target_questions) <> exam.question_count then raise exception 'Quantidade de questões diferente da configuração da prova.'; end if;
  for item in select value from jsonb_array_elements(target_questions) loop
    idx := idx + 1;
    if jsonb_typeof(item) is distinct from 'object' or item->>'number' is distinct from idx::text then raise exception 'Numeração de questões inválida.'; end if;
    discipline := btrim(coalesce(item->>'discipline','')); topic := btrim(coalesce(item->>'topic',''));
    subtopic := btrim(coalesce(item->>'subtopic','')); answer := upper(btrim(coalesce(item->>'answer','')));
    if length(discipline)>100 or length(topic)>180 or length(subtopic)>180
      or (answer <> '' and not (length(answer)=1 and strpos(exam.alternatives || 'X',answer)>0))
      or (publish_exam and (discipline='' or topic='' or answer='')) then
      raise exception 'Revise a disciplina, assunto e gabarito de todas as questões.';
    end if;
    cleaned := cleaned || jsonb_build_array(jsonb_build_object('number',idx,'discipline',discipline,'topic',topic,'subtopic',subtopic,'answer',answer));
  end loop;
  update public.simulado_exams set questions=cleaned,published=coalesce(publish_exam,false),updated_at=now() where id=target_exam;
end;
$$;

-- Cálculo do diagnóstico no banco, a partir das respostas digitadas e do gabarito
-- publicado. Não atribui TRI, causa de erro nem uma nota artificial de 0 a 1000.
create or replace function public.save_simulado_diagnostic(target_booking uuid,target_exam uuid,target_answers jsonb,target_notes text)
returns void language plpgsql security definer set search_path = ''
as $$
declare booking public.accompaniment_bookings%rowtype; exam public.simulado_exams%rowtype;
idx integer; response text; totals record; grouped jsonb;
begin
  if auth.uid() is null or not exists (select 1 from public.accompaniment_monitor_profiles m where m.profile_id=auth.uid() and m.is_enabled) then
    raise exception 'Apenas monitores habilitados podem corrigir simulados.';
  end if;
  select * into booking from public.accompaniment_bookings where id=target_booking for update;
  if not found or booking.monitor_id is distinct from auth.uid() or booking.status='cancelled' then raise exception 'Atendimento inválido ou de outro monitor.'; end if;
  select * into exam from public.simulado_exams where id=target_exam and published;
  if not found then raise exception 'Selecione uma prova publicada.'; end if;
  if jsonb_typeof(target_answers) is distinct from 'array' then raise exception 'Cartão-resposta inválido.'; end if;
  if jsonb_array_length(target_answers) <> exam.question_count then raise exception 'Quantidade de respostas inválida.'; end if;
  for idx in 0..exam.question_count-1 loop
    response := target_answers->>idx;
    if jsonb_typeof(target_answers->idx) is distinct from 'string' or response is null
      or (response <> '-' and not (length(response)=1 and strpos(exam.alternatives,response)>0)) then
      raise exception 'Preencha cada resposta, usando em branco quando necessário.';
    end if;
  end loop;

  with scored as (
    select q->>'discipline' as discipline, q->>'topic' as topic, q->>'subtopic' as subtopic,
      case when q->>'answer'='X' then 'annulled'
           when target_answers->>((q->>'number')::integer-1)='-' then 'blank'
           when q->>'answer'=target_answers->>((q->>'number')::integer-1) then 'correct' else 'wrong' end as result
    from jsonb_array_elements(exam.questions) q
  ), buckets as (
    select discipline,topic,subtopic,count(*)::integer as total,
      count(*) filter(where result='correct')::integer as correct,
      count(*) filter(where result='wrong')::integer as wrong,
      count(*) filter(where result='blank')::integer as blank,
      count(*) filter(where result='annulled')::integer as annulled
    from scored group by discipline,topic,subtopic
  )
  select coalesce(jsonb_agg(to_jsonb(buckets) order by (wrong+blank) desc,discipline,topic,subtopic),'[]'::jsonb) as group_rows,
         coalesce(sum(correct),0)::integer as correct, coalesce(sum(wrong),0)::integer as wrong,
         coalesce(sum(blank),0)::integer as blank, coalesce(sum(annulled),0)::integer as annulled
  into totals from buckets;
  grouped := totals.group_rows;
  insert into public.simulado_diagnostics(booking_id,exam_id,student_id,monitor_id,exam_title,question_count,correct_count,wrong_count,blank_count,annulled_count,groups,answers,notes)
  values(target_booking,target_exam,booking.student_id,booking.monitor_id,exam.title,exam.question_count,totals.correct,totals.wrong,totals.blank,totals.annulled,grouped,target_answers,left(coalesce(target_notes,''),5000))
  on conflict(booking_id) do update set exam_id=excluded.exam_id,exam_title=excluded.exam_title,question_count=excluded.question_count,correct_count=excluded.correct_count,wrong_count=excluded.wrong_count,blank_count=excluded.blank_count,annulled_count=excluded.annulled_count,groups=excluded.groups,answers=excluded.answers,notes=excluded.notes,updated_at=now();
end;
$$;
revoke all on function public.create_simulado_exam(text,integer,text) from public, anon;
revoke all on function public.save_simulado_mapping(uuid,jsonb,boolean) from public, anon;
revoke all on function public.save_simulado_diagnostic(uuid,uuid,jsonb,text) from public, anon;
grant execute on function public.create_simulado_exam(text,integer,text) to authenticated;
grant execute on function public.save_simulado_mapping(uuid,jsonb,boolean) to authenticated;
grant execute on function public.save_simulado_diagnostic(uuid,uuid,jsonb,text) to authenticated;

-- Link opcional da consulta de desempenho, visível apenas ao aluno,
-- ao monitor responsável e à administração. Não cria salas de vídeo.
create table if not exists public.simulado_meeting_links (
  booking_id uuid primary key references public.accompaniment_bookings(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete restrict,
  monitor_id uuid not null references public.profiles(id) on delete restrict,
  meeting_url text not null check (length(meeting_url) <= 1000 and meeting_url ~ '^https://[^[:space:]]+$'),
  updated_at timestamptz not null default now()
);
alter table public.simulado_meeting_links enable row level security;
revoke all on public.simulado_meeting_links from anon, authenticated;
grant select on public.simulado_meeting_links to authenticated;
drop policy if exists simulado_meeting_links_participants on public.simulado_meeting_links;
create policy simulado_meeting_links_participants on public.simulado_meeting_links
for select to authenticated using (
  student_id = auth.uid() or public.is_admin() or
  (monitor_id = auth.uid() and exists (
    select 1 from public.accompaniment_monitor_profiles m
    where m.profile_id=auth.uid() and m.is_enabled
  ))
);

create or replace function public.save_simulado_meeting(target_booking uuid,target_url text)
returns void language plpgsql security definer set search_path = ''
as $$
declare booking public.accompaniment_bookings%rowtype; link text := btrim(coalesce(target_url,''));
begin
  if auth.uid() is null or not exists (select 1 from public.accompaniment_monitor_profiles m where m.profile_id=auth.uid() and m.is_enabled) then
    raise exception 'Apenas monitores habilitados podem salvar links de atendimento.';
  end if;
  select * into booking from public.accompaniment_bookings where id=target_booking for update;
  if not found or booking.monitor_id is distinct from auth.uid() or booking.status<>'scheduled' then
    raise exception 'Atendimento inválido ou não agendado.';
  end if;
  if link='' then
    delete from public.simulado_meeting_links where booking_id=target_booking;
    return;
  end if;
  if length(link)>1000 or link !~ '^https://[^[:space:]]+$' then raise exception 'Informe um link de chamada HTTPS válido.'; end if;
  insert into public.simulado_meeting_links(booking_id,student_id,monitor_id,meeting_url)
  values(target_booking,booking.student_id,booking.monitor_id,link)
  on conflict(booking_id) do update set meeting_url=excluded.meeting_url,updated_at=now();
end;
$$;
revoke all on function public.save_simulado_meeting(uuid,text) from public, anon;
grant execute on function public.save_simulado_meeting(uuid,text) to authenticated;

commit;
