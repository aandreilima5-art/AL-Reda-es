create table public.simulado_sheet_requests (
 id uuid primary key default gen_random_uuid(),
 student_id uuid not null references public.profiles(id) on delete cascade,
 exam_id uuid not null references public.simulado_exams(id) on delete restrict,
 exam_title text not null,
 question_count integer not null check (question_count between 1 and 300),
 original_start integer not null,
 alternatives text not null,
 file_path text not null unique,
 status text not null default 'pending' check (status in ('pending','completed','returned')),
 feedback text not null default '' check (char_length(feedback)<=2000),
 reviewed_by uuid references public.profiles(id) on delete set null,
 result_id uuid unique references public.simulado_auto_submissions(id) on delete set null,
 created_at timestamptz not null default now(),
 reviewed_at timestamptz
);
alter table public.simulado_sheet_requests enable row level security;
revoke all on public.simulado_sheet_requests from public, anon, authenticated, service_role;
grant select,insert,update on public.simulado_sheet_requests to service_role;
create unique index simulado_sheet_one_pending on public.simulado_sheet_requests(student_id,exam_id) where status='pending';
create index simulado_sheet_queue on public.simulado_sheet_requests(status,created_at);
create index simulado_sheet_history on public.simulado_sheet_requests(student_id,created_at desc);
create or replace function public.simulado_complete_sheet(p_request uuid,p_monitor uuid,p_answers jsonb,p_feedback text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare
 r public.simulado_sheet_requests%rowtype;
 e record;
 v_result uuid;
 v_correct integer; v_wrong integer; v_blank integer; v_annulled integer;
 v_groups jsonb; v_detail jsonb;
begin
 select * into r from public.simulado_sheet_requests where id=p_request for update;
 if not found or r.status<>'pending' then raise exception 'Esta solicitação já foi encerrada ou não existe.'; end if;
 if p_monitor is null then raise exception 'Monitor inválido.'; end if;
 select id,title,question_count,alternatives,questions,original_start into e
 from public.simulado_exams where id=r.exam_id and published;
 if not found or e.question_count<>r.question_count or e.original_start<>r.original_start or e.alternatives<>r.alternatives
 or jsonb_typeof(e.questions)<>'array' or jsonb_array_length(e.questions)<>e.question_count then raise exception 'Prova indisponível ou alterada.'; end if;
 if jsonb_typeof(p_answers) is distinct from 'array' or jsonb_array_length(p_answers)<>e.question_count then raise exception 'Confirme todas as respostas.'; end if;
 if exists(select 1 from jsonb_array_elements(e.questions) with ordinality as x(q,n)
 where q->>'number' is distinct from n::text or coalesce(q->>'answer','')=''
 or (q->>'answer'<>'X' and (length(q->>'answer')<>1 or strpos(e.alternatives,q->>'answer')=0))
 or jsonb_typeof(p_answers->(n::int-1)) is distinct from 'string'
 or ((p_answers->>(n::int-1))<>'-' and (length(p_answers->>(n::int-1))<>1 or strpos(e.alternatives,p_answers->>(n::int-1))=0))) then raise exception 'Gabarito ou respostas inválidas.'; end if;
 with marked as (
 select n,coalesce((q->>'original_number')::int,e.original_start+n::int-1) as number,
 coalesce(q->>'discipline','') as discipline,coalesce(q->>'topic','') as topic,coalesce(q->>'subtopic','') as subtopic,
 q->>'answer' as answer, p_answers->>(n::int-1) as selected,
 case when q->>'answer'='X' then 'annulled' when p_answers->>(n::int-1)='-' then 'blank' when p_answers->>(n::int-1)=q->>'answer' then 'correct' else 'wrong' end as result
 from jsonb_array_elements(e.questions) with ordinality as x(q,n)
 ), grouped as (
 select discipline,topic,subtopic,count(*) as total,count(*) filter(where result='correct') as correct,count(*) filter(where result='wrong') as wrong,count(*) filter(where result='blank') as blank,count(*) filter(where result='annulled') as annulled from marked group by discipline,topic,subtopic
 )
 select count(*) filter(where result='correct'),count(*) filter(where result='wrong'),count(*) filter(where result='blank'),count(*) filter(where result='annulled'),
 (select jsonb_agg(to_jsonb(g) order by discipline,topic,subtopic) from grouped g),
 jsonb_agg(jsonb_build_object('number',number,'selected',selected,'answer',answer,'result',result,'discipline',discipline,'topic',topic) order by n)
 into v_correct,v_wrong,v_blank,v_annulled,v_groups,v_detail from marked;
 insert into public.simulado_auto_submissions(student_id,exam_id,exam_title,question_count,correct_count,wrong_count,blank_count,annulled_count,groups,answers,detail)
 values(r.student_id,r.exam_id,r.exam_title,r.question_count,v_correct,v_wrong,v_blank,v_annulled,v_groups,p_answers,v_detail)
 returning id into v_result;
 update public.simulado_sheet_requests set status='completed',reviewed_by=p_monitor,reviewed_at=now(),feedback=left(coalesce(p_feedback,''),2000),result_id=v_result where id=r.id;
 return v_result;
end; $$;
revoke all on function public.simulado_complete_sheet(uuid,uuid,jsonb,text) from public,anon,authenticated;
grant execute on function public.simulado_complete_sheet(uuid,uuid,jsonb,text) to service_role;
