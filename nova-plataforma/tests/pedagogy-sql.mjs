// Run with @electric-sql/pglite installed locally; no production dependency.
const {PGlite}=await import(process.env.PGLITE_MODULE||'@electric-sql/pglite');
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const db=new PGlite();
const id=n=>n.toString(16).padStart(8,'0')+'-0000-4000-8000-000000000000';
const [stu,other,mentor,corr,mon,teacher,admin]=[1,2,3,4,5,6,7].map(id);
await db.exec(`
create role anon;create role authenticated;create role service_role bypassrls;
create schema auth;create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
create type public.app_role as enum('student','mentor','corrector','admin','teacher');
create table profiles(id uuid primary key,full_name text,role public.app_role,created_at timestamptz default now());
create function public.is_admin() returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=auth.uid() and role='admin')$$;
create table mentor_profiles(profile_id uuid primary key,is_enabled bool);
create table corrector_profiles(profile_id uuid primary key,is_enabled bool);
create table accompaniment_monitor_profiles(profile_id uuid primary key,is_enabled bool);
create table private_teacher_profiles(profile_id uuid primary key,is_enabled bool);
create table interactive_monitor_profiles(profile_id uuid primary key,is_enabled bool);
create table mentorship_enrollments(id uuid primary key default gen_random_uuid(),student_id uuid,mentor_id uuid,status text,starts_at timestamptz,ends_at timestamptz);
create table mentorship_goals(id uuid,title text,enrollment_id uuid,status text,due_date date);
create table mentorship_sessions(id uuid primary key default gen_random_uuid(),enrollment_id uuid,scheduled_at timestamptz,duration_minutes int,status text,updated_at timestamptz default now());
create table mentorship_session_requests(id uuid primary key default gen_random_uuid(),enrollment_id uuid,mentor_id uuid,student_id uuid,requested_at timestamptz,duration_minutes int,status text,session_id uuid,updated_at timestamptz default now());
create table mentorship_weekly_availability(mentor_id uuid,weekday int,active bool,starts_at time,ends_at time,slot_minutes int);
create table monitoring_availability_slots(id uuid primary key default gen_random_uuid(),starts_at timestamptz unique,ends_at timestamptz,status text default 'available' check(status in ('available','booked','cancelled')),created_by uuid,booked_by uuid,corrector_confirmed_at timestamptz,cancelled_at timestamptz,cancellation_reason text);
create table accompaniment_availability_slots(id uuid primary key default gen_random_uuid(),monitor_id uuid,starts_at timestamptz,ends_at timestamptz,status text default 'available' check(status in ('available','booked')),booked_by uuid,unique(monitor_id,starts_at));
create table accompaniment_bookings(id uuid primary key default gen_random_uuid(),slot_id uuid unique references accompaniment_availability_slots(id),student_id uuid,monitor_id uuid,status text default 'scheduled',student_notes text,score int,monitor_feedback text,simulado_path text,wallet_transaction_id uuid,updated_at timestamptz default now());
create table essays(id uuid primary key,student_id uuid,title text);
create table essay_assignments(essay_id uuid,corrector_id uuid,status text);
create table essay_corrections(id uuid,essay_id uuid,score numeric,status text,completed_at timestamptz,general_feedback text,criterion_scores jsonb,rubric_snapshot jsonb default '{}'::jsonb);
create table essay_rubrics(id uuid primary key,title text,max_score numeric,instructions text,is_active bool);
create table rubric_criteria(id uuid primary key,rubric_id uuid references essay_rubrics(id),title text,description text,max_score numeric,sort_order int);
create table private_lesson_requests(id uuid primary key default gen_random_uuid(),student_id uuid,teacher_id uuid,status text,requested_at timestamptz,created_at timestamptz default now(),updated_at timestamptz default now());
create table interactive_monitoring_sessions(id uuid,created_by uuid,status text,starts_at timestamptz);
create table interactive_monitoring_questions(id uuid,session_id uuid,student_id uuid);
create table student_general_questions(student_id uuid,answered_by uuid);
create table user_notifications(user_id uuid,notification_type text,title text,body text,href text,in_app_visible bool);
create schema storage;
create table storage.buckets(id text primary key,name text,public bool,file_size_limit int,allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,metadata jsonb);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as $$select string_to_array(name,'/')$$;
grant usage on schema auth,storage to authenticated;grant all on storage.objects to authenticated;
`);
for(const t of ['essay_credit_transactions','monitoring_wallet_transactions','monitoring_credit_transactions','mentorship_credit_transactions','accompaniment_wallet_transactions','private_lesson_wallet_transactions','interactive_monitoring_wallet_transactions'])await db.exec(`create table ${t}(id uuid primary key default gen_random_uuid(),student_id uuid,amount_delta integer,transaction_type text,description text,idempotency_key text unique,created_by uuid,session_id uuid,created_at timestamptz default now())`);
await db.exec(`create function public.book_monitoring_slot(uuid) returns uuid language sql as $$select null::uuid$$;`);
for(const m of ['202612200001_simulado_exam_diagnostics.sql','202612220001_pedagogical_profile.sql','202612220002_student_booking_changes.sql','202612220003_professional_rooms.sql','202612220004_essay_monitoring_history.sql','202612220005_essay_monitoring_feedback.sql','202612220006_essay_monitoring_rubrics.sql']){
 try{await db.exec(await fs.readFile(new URL('../supabase/migrations/'+m,import.meta.url),'utf8'));console.log('Migration OK:',m)}catch(e){console.error('FAILED',m,e.message,e.detail,e.where);throw e}
}
const adminQuery=async(q,p=[])=>{await db.exec('reset role');return p.length?db.query(q,p):db.exec(q)};
const login=async(uid)=>{await db.exec('reset role');await db.query("select set_config('test.uid',$1,false)",[uid]);await db.exec('set role authenticated')};
const scalar=async(q,p=[])=>Object.values((await db.query(q,p)).rows[0]||{})[0];
await adminQuery(`insert into profiles(id,full_name,role) values
('${stu}','Aluno','student'),('${other}','Outro','student'),('${mentor}','Mentor','mentor'),('${corr}','Corretor','corrector'),('${mon}','Monitor','corrector'),('${teacher}','Professor','teacher'),('${admin}','Admin','admin');
insert into mentor_profiles values('${mentor}',true);insert into corrector_profiles values('${corr}',true);insert into accompaniment_monitor_profiles values('${mon}',true);insert into private_teacher_profiles values('${teacher}',true);
insert into mentorship_enrollments(id,student_id,mentor_id,status) values('${id(10)}','${stu}','${mentor}','active');
insert into mentorship_sessions(id,enrollment_id,scheduled_at,duration_minutes,status) values('${id(11)}','${id(10)}',now()+interval '2 days',30,'scheduled');
insert into monitoring_availability_slots(id,starts_at,ends_at,created_by) values('${id(20)}',now()+interval '2 days',now()+interval '2 days 30 minutes','${corr}'),('${id(21)}',now()+interval '3 days',now()+interval '3 days 30 minutes','${corr}');
insert into accompaniment_availability_slots(id,monitor_id,starts_at,ends_at) values('${id(30)}','${mon}',now()+interval '2 days',now()+interval '2 days 30 minutes'),('${id(31)}','${mon}',now()+interval '3 days',now()+interval '3 days 30 minutes');
insert into storage.objects(bucket_id,name,metadata) values('monitoring-essays','${stu}/test.pdf','{"mimetype":"application/pdf"}'),('simulado-acompanhamento','${stu}/sim.pdf','{"mimetype":"application/pdf"}');
insert into monitoring_wallet_transactions(student_id,amount_delta) values('${stu}',2);insert into monitoring_credit_transactions(student_id,amount_delta) values('${stu}',2);insert into accompaniment_wallet_transactions(student_id,amount_delta) values('${stu}',1);
insert into private_lesson_requests(id,student_id,teacher_id,status) values('${id(40)}','${stu}','${teacher}','pending');
`);
await login(stu);await assert.rejects(()=>scalar('select public.get_pedagogical_profile($1)',[stu]),/permissão/);await assert.rejects(()=>scalar('select public.get_pedagogical_profile($1)',[other]),/permissão/);
await assert.rejects(()=>scalar('select public.book_monitoring_slot_with_pdf($1,$2)',[id(20),null]),/PDF/);
await scalar('select public.book_monitoring_slot_with_pdf($1,$2)',[id(20),stu+'/test.pdf']);
await login(corr);let profile=await scalar('select public.get_pedagogical_profile($1)',[stu]);assert.equal(profile.credits.monitoring,1);assert.equal(profile.credits.mentorship,undefined);
assert.equal(await scalar('select public.monitoring_pdf_path($1)',[id(20)]),stu+'/test.pdf');
await scalar("select public.add_pedagogical_note($1,'essay','Atenção à tese','Detalhar intervenção','Revisar')",[stu]);
await scalar("select public.save_professional_room('essay','https://meet.google.com/abc-defg-hij')");
assert.equal(await scalar("select public.get_professional_booking_room('essay',$1)",[id(20)]),'https://meet.google.com/abc-defg-hij');
await login(mentor);profile=await scalar('select public.get_pedagogical_profile($1)',[stu]);assert.equal(profile.notes.length,1);assert.equal(profile.credits.monitoring,1);await assert.rejects(()=>scalar('select public.get_pedagogical_profile($1)',[other]),/permissão/);
await login(stu);assert.equal(await scalar("select public.get_professional_booking_room('essay',$1)",[id(20)]),null);
await scalar('select public.student_change_monitoring_booking($1,$2)',[id(20),id(21)]);
await scalar('select public.student_change_monitoring_booking($1,null)',[id(21)]);await assert.rejects(()=>scalar('select public.student_change_monitoring_booking($1,null)',[id(21)]),/alterada/);
await adminQuery('select 1');assert.equal(Number(await scalar('select sum(amount_delta) from monitoring_wallet_transactions where student_id=$1',[stu])),2);
assert.equal(Number(await scalar('select count(*) from monitoring_availability_slots where status=\'available\'')),2);
await login(stu);const booking=await scalar('select public.book_accompaniment_slot($1,$2,$3)',[id(30),stu+'/sim.pdf','teste']);
await scalar('select public.student_change_accompaniment_booking($1,$2)',[booking,id(31)]);
await login(mon);const exam=await scalar("select public.create_simulado_exam('Prova',2,'ABCD')");
await scalar('select public.save_simulado_mapping($1,$2,true)',[exam,JSON.stringify([{number:1,discipline:'Mat',topic:'Funções',subtopic:'',answer:'A'},{number:2,discipline:'Mat',topic:'Log',subtopic:'',answer:'A'}])]);
await scalar('select public.save_simulado_with_pedagogy($1,$2,$3,$4,$5,$6,$7,$8,$9)',[booking,exam,JSON.stringify(['A','B']),'Orientação','higher','partial','difficulty','Mais difícil',JSON.stringify({'2':'difficulty'})]);
profile=await scalar('select public.get_pedagogical_profile($1)',[stu]);assert.equal(profile.assessments[0].conclusion,'difficulty');assert.equal(profile.exams[0].correct_count,1);
await login(stu);assert.equal(Number(await scalar('select count(*) from public.simulado_pedagogical_assessments')),0);
await scalar('select public.student_change_accompaniment_booking($1,null)',[booking]);await assert.rejects(()=>scalar('select public.student_change_accompaniment_booking($1,null)',[booking]),/alterado/);
await scalar('select public.student_change_mentorship_booking($1,false,null)',[id(11)]);
await scalar('select public.student_change_lesson_request($1,null)',[id(40)]);
await adminQuery('select 1');assert.equal(Number(await scalar('select sum(amount_delta) from accompaniment_wallet_transactions where student_id=$1',[stu])),1);
// Historical bookings stay available, do not consume more credits, and only the
// original enabled corrector can write a single report. Mentor sees the grade.
await adminQuery(`insert into monitoring_availability_slots(id,starts_at,ends_at,status,created_by,booked_by) values
 ('${id(60)}',now()-interval '1 day',now()-interval '23 hours 30 minutes','booked','${corr}','${stu}'),
 ('${id(61)}',now()-interval '2 days',now()-interval '47 hours 30 minutes','cancelled','${corr}','${stu}'),
 ('${id(62)}',now()+interval '4 days',now()+interval '4 days 30 minutes','booked','${corr}','${stu}'),
 ('${id(63)}',now()-interval '3 days',now()-interval '71 hours 30 minutes','booked','${mentor}','${stu}');`);
const reportSql='select public.save_essay_monitoring_report($1,$2,$3,$4,$5,$6,$7)';
const args=[id(60),stu,'Revisamos a tese','Desenvolver argumentos','Treinar conclusão',32,40];
await login(corr);
let recent=(await db.query('select * from public.list_essay_monitoring_history(0)')).rows;
assert.deepEqual(recent.map(r=>r.id),[id(60)]);assert.equal(recent[0].report_id,null);
assert.equal((await scalar('select public.get_essay_monitoring_report($1,$2)',[id(60),stu])).can_record,true);
await assert.rejects(()=>scalar(reportSql,[id(62),...args.slice(1)]),/não iniciado/);
await assert.rejects(()=>scalar(reportSql,[id(61),...args.slice(1)]),/inválido/);
await assert.rejects(()=>scalar(reportSql,[id(63),...args.slice(1)]),/inválido/);
await assert.rejects(()=>scalar(reportSql,[...args.slice(0,5),41,40]),/nota/);
assert.equal(await scalar('select public.get_essay_monitoring_report($1,$2)',[id(60),other]),null);
const reportId=await scalar(reportSql,args);
assert.equal(await scalar(reportSql,[...args.slice(0,5),34,40]),reportId);
recent=(await db.query('select * from public.list_essay_monitoring_history(0)')).rows;
assert.equal(recent[0].report_id,reportId);assert.equal(Number(recent[0].score),34);
profile=await scalar('select public.get_pedagogical_profile($1)',[stu]);assert.equal(profile.notes.filter(n=>n.monitoring_report).length,1);
assert.equal(profile.encounters.find(e=>e.id===id(60)).status,'recorded');
await login(mentor);profile=await scalar('select public.get_pedagogical_profile($1)',[stu]);
assert.equal(profile.notes.find(n=>n.monitoring_report).score,34);assert.equal(profile.notes.find(n=>n.monitoring_report).score_max,40);
await assert.rejects(()=>scalar(reportSql,args),/permissão/);
await login(stu);await assert.rejects(()=>scalar(reportSql,args),/permissão/);
await assert.rejects(()=>db.query('select * from public.list_essay_monitoring_history(0)'),/restrito/);
assert.equal(await scalar('select public.get_essay_monitoring_report($1,$2)',[id(60),stu]),null);
await assert.rejects(()=>db.query('select * from public.pedagogical_notes'),/permission denied/);
await adminQuery('select 1');assert.equal(Number(await scalar('select sum(amount_delta) from monitoring_wallet_transactions where student_id=$1',[stu])),2);
// Only explicitly published fields are visible to the student; a previous
// private report and its grade must never be copied to the student table.
await login(stu);assert.equal(Number(await scalar('select count(*) from essay_monitoring_feedback')),0);
await login(corr);const combinedSql='select public.save_essay_monitoring_report_with_feedback($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)';
const combinedArgs=[id(60),stu,'SEGREDO interno','SEGREDO ponto','SEGREDO orientação','Tema trabalhado',36,40,'Parecer público','Melhorar argumentação','Praticar introdução',false];
assert.equal(await scalar(combinedSql,combinedArgs),reportId);
let detail=await scalar('select public.get_essay_monitoring_report($1,$2)',[id(60),stu]);assert.equal(detail.student_feedback.published,false);assert.equal(detail.observations,'SEGREDO interno');
await login(stu);assert.equal(Number(await scalar('select count(*) from essay_monitoring_feedback')),0);await assert.rejects(()=>scalar(combinedSql,combinedArgs),/permissão/);
await login(corr);assert.equal(await scalar(combinedSql,[...combinedArgs.slice(0,11),true]),reportId);
await login(stu);
let visible=(await db.query('select * from essay_monitoring_feedback')).rows;
assert.equal(visible.length,1);assert.equal(Number(visible[0].score),36);assert.equal(visible[0].feedback,'Parecer público');assert(!JSON.stringify(visible).includes('SEGREDO'));
await assert.rejects(()=>db.query('update essay_monitoring_feedback set score=40'),/permission denied/);
await login(other);assert.equal(Number(await scalar('select count(*) from essay_monitoring_feedback')),0);
await login(mentor);profile=await scalar('select public.get_pedagogical_profile($1)',[stu]);assert.equal(profile.essays[0].source,'monitoring');assert.equal(profile.essays[0].score,36);assert.equal(profile.essays[0].feedback,'Parecer público');assert.equal(profile.notes.find(n=>n.monitoring_report).observations,'SEGREDO interno');assert.equal(profile.notes.find(n=>n.monitoring_report).student_feedback.feedback,'Parecer público');
await login(corr);await scalar(combinedSql,[...combinedArgs.slice(0,11),false]);
await login(stu);assert.equal(Number(await scalar('select count(*) from essay_monitoring_feedback')),0);
await login(corr);await scalar(combinedSql,[...combinedArgs.slice(0,2),'','','',...combinedArgs.slice(5,11),true]);
await login(stu);assert.equal(Number(await scalar('select count(*) from essay_monitoring_feedback')),1);
await adminQuery('select 1');assert.equal(Number(await scalar('select sum(amount_delta) from monitoring_wallet_transactions where student_id=$1',[stu])),2);
await adminQuery(`insert into essay_rubrics values ('${id(70)}','Modelo ENEM',1000,'Cinco competências',true), ('${id(71)}','Modelo OCP',40,'Quatro competências',true);
 insert into rubric_criteria values
 ('${id(72)}','${id(70)}','C1','Norma culta',200,1),('${id(73)}','${id(70)}','C2','Tema',200,2),('${id(74)}','${id(70)}','C3','Argumentos',200,3),('${id(75)}','${id(70)}','C4','Coesão',200,4),('${id(76)}','${id(70)}','C5','Intervenção',200,5),
 ('${id(77)}','${id(71)}','C1','Critério 1',10,1),('${id(78)}','${id(71)}','C2','Critério 2',10,2),('${id(79)}','${id(71)}','C3','Critério 3',10,3),('${id(80)}','${id(71)}','C4','Critério 4',10,4);`);
const rubricSql='select public.save_essay_monitoring_report_with_rubric($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)';
const listRubricSql='select public.list_essay_monitoring_rubrics($1,$2)';
const ocpGrades=Object.fromEntries([77,78,79,80].map((n,i)=>[id(n),{score:[10,8,9,7][i],feedback:'Parecer da competência '+(i+1)}]));
const rubricArgs=[...combinedArgs.slice(0,11),true,id(71),JSON.stringify(ocpGrades)];
await login(corr);
let models=await scalar(listRubricSql,[id(60),stu]);assert.equal(models.length,2);assert.equal(models.find(m=>m.id===id(70)).rubric_criteria.length,5);
const missing={...ocpGrades,[id(80)]:{score:null,feedback:''}};
await assert.rejects(()=>scalar(rubricSql,[...rubricArgs.slice(0,13),JSON.stringify(missing)]),/competência/);
await assert.rejects(()=>scalar(rubricSql,[...rubricArgs.slice(0,13),JSON.stringify({...ocpGrades,[id(77)]:{score:11,feedback:'Acima do máximo'}})]),/Nota inválida/);
await assert.rejects(()=>scalar(rubricSql,[...rubricArgs.slice(0,13),JSON.stringify({...ocpGrades,[id(77)]:{score:10,feedback:''}})]),/competência/);
await scalar(rubricSql,[...rubricArgs.slice(0,11),false,id(71),JSON.stringify(missing)]);
await login(stu);assert.equal(Number(await scalar('select count(*) from essay_monitoring_feedback')),0);
await assert.rejects(()=>scalar(rubricSql,rubricArgs),/permissão/);await assert.rejects(()=>scalar(listRubricSql,[id(60),stu]),/permissão/);
await login(corr);assert.equal(await scalar(rubricSql,rubricArgs),reportId);
await assert.rejects(()=>scalar(combinedSql,combinedArgs),/Atualize/);
await login(stu);visible=(await db.query('select * from essay_monitoring_feedback')).rows;
assert.equal(Number(visible[0].score),34);assert.equal(Number(visible[0].score_max),40);assert.equal(visible[0].rubric_snapshot.title,'Modelo OCP');
assert.equal(visible[0].criterion_scores.length,4);assert.equal(visible[0].criterion_scores[1].feedback,'Parecer da competência 2');assert(!JSON.stringify(visible).includes('SEGREDO'));
await login(mentor);profile=await scalar('select public.get_pedagogical_profile($1)',[stu]);assert.equal(profile.essays[0].criterion_scores.length,4);assert.equal(profile.essays[0].rubric_snapshot.title,'Modelo OCP');
await adminQuery(`update essay_rubrics set title='Modelo alterado',max_score=80,is_active=false where id='${id(71)}';update rubric_criteria set max_score=20 where rubric_id='${id(71)}'`);
await login(corr);models=await scalar(listRubricSql,[id(60),stu]);assert.equal(models.length,1);
await scalar(rubricSql,rubricArgs);
detail=await scalar('select public.get_essay_monitoring_report($1,$2)',[id(60),stu]);assert.equal(detail.student_feedback.rubric_snapshot.title,'Modelo OCP');assert.equal(detail.student_feedback.score_max,40);
const enemGrades=Object.fromEntries([72,73,74,75,76].map((n,i)=>[id(n),{score:[180,160,200,180,160][i],feedback:'Devolutiva ENEM '+(i+1)}]));
await scalar(rubricSql,[...rubricArgs.slice(0,12),id(70),JSON.stringify(enemGrades)]);
await login(stu);visible=(await db.query('select * from essay_monitoring_feedback')).rows;assert.equal(Number(visible[0].score),880);assert.equal(Number(visible[0].score_max),1000);assert.equal(visible[0].criterion_scores.length,5);
await adminQuery('select 1');assert.equal(Number(await scalar('select sum(amount_delta) from monitoring_wallet_transactions where student_id=$1',[stu])),2);
console.log('PASS: monitoring rubric selection, total computed, draft privacy, incomplete and excessive grades rejected, archival snapshot, per-criterion feedback, no extra credit.');
console.log('PASS: separate public/draft feedback, private notes, grade in performance, no accidental publication, owner-only read, unchanged wallets.');
console.log('PASS: monitoring history, linked report, update, score scale, privacy, future/cancelled restrictions and untouched credits.');
console.log('PASS: booking + refund + reschedule, PDF scope, private notes and assessment, reusable room access, mentorship/lesson cancel.');
// Migration 009 deliberately runs before not-yet-applied 007/008.
await adminQuery('select 1');
await db.exec('grant select on public.mentor_profiles to authenticated');
await db.exec(await fs.readFile(new URL('../supabase/migrations/202612220009_essay_monitoring_corrected_pdf.sql',import.meta.url),'utf8'));
console.log('Migration OK: 202612220009_essay_monitoring_corrected_pdf.sql');
const pdfSave='select public.save_essay_monitoring_report_with_pdf($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)';
const pdfA=corr+'/'+id(60)+'/'+id(113)+'.pdf',pdfB=corr+'/'+id(60)+'/'+id(114)+'.pdf';
const invalidPdf=corr+'/'+id(60)+'/'+id(115)+'.pdf';
const pdfGraded=[...rubricArgs.slice(0,12),id(70),JSON.stringify(enemGrades)];
const pdfOnly=[id(60),stu,'','','','Redação em PDF',null,null,'','','',true,null,'{}'];
const upload=(name,metadata={mimetype:'application/pdf',size:1500})=>db.query("insert into storage.objects(bucket_id,name,metadata) values('monitoring-corrections',$1,$2::jsonb)",[name,JSON.stringify(metadata)]);
const readable=async(name)=>Number(await scalar("select count(*) from storage.objects where bucket_id='monitoring-corrections' and name=$1",[name]));
await login(stu);await assert.rejects(()=>upload(pdfA),/row-level security/);
await login(other);await assert.rejects(()=>scalar(pdfSave,[...pdfOnly,'replace',pdfA]),/permissão/);
await login(corr);await upload(pdfA);await upload(pdfB);await upload(invalidPdf,{mimetype:'image/png',size:1500});
await assert.rejects(()=>upload(corr+'/'+id(62)+'/'+id(116)+'.pdf'),/row-level security/);
await assert.rejects(()=>scalar(pdfSave,[...pdfOnly,'replace',invalidPdf]),/PDF/);
await assert.rejects(()=>scalar(pdfSave,[...pdfOnly,'replace',corr+'/'+id(61)+'/'+id(113)+'.pdf']),/PDF/);
await scalar(pdfSave,[...pdfGraded.slice(0,11),false,...pdfGraded.slice(12),'replace',pdfA]);
await login(stu);assert.equal(await readable(pdfA),0);assert.equal(Number(await scalar('select count(*) from essay_monitoring_feedback')),0);
await login(corr);assert.equal(await readable(pdfA),1);
assert.equal((await scalar(pdfSave,[...pdfGraded,'keep',null])).pdf_path,pdfA);
await login(stu);assert.equal(await readable(pdfA),1);assert.equal((await db.query('select * from essay_monitoring_feedback')).rows[0].corrected_pdf_path,pdfA);
await login(other);assert.equal(await readable(pdfA),0);
await login(mentor);assert.equal(await readable(pdfA),0);
await login(corr);assert.equal((await db.query("delete from storage.objects where name=$1 returning id",[pdfA])).rows.length,0);
assert.equal((await scalar(pdfSave,[...pdfGraded,'replace',pdfB])).previous_pdf_path,pdfA);
assert.equal((await db.query("delete from storage.objects where name=$1 returning id",[pdfA])).rows.length,1);
await login(stu);assert.equal(await readable(pdfB),1);assert.equal(await readable(pdfA),0);
await login(corr);await scalar(pdfSave,[...pdfOnly,'keep',null]);
await login(stu);let pdfFeedback=(await db.query('select * from essay_monitoring_feedback')).rows[0];assert.equal(pdfFeedback.corrected_pdf_path,pdfB);assert.equal(pdfFeedback.score,null);assert.equal(pdfFeedback.published,true);
await login(corr);await scalar(pdfSave,[...pdfOnly,'remove',null]);
await login(stu);assert.equal(await readable(pdfB),0);
await login(corr);await scalar(pdfSave,[...pdfGraded,'keep',null]);
await adminQuery('select 1');assert.equal(Number(await scalar('select sum(amount_delta) from monitoring_wallet_transactions where student_id=$1',[stu])),2);
console.log('PASS: corrected PDF-only feedback, optional attachment, draft confidentiality, student ownership, unauthorized uploads, linked file protection, replacement/removal, existing grading and credits.');
// Apply intake after testing old migrations to verify backward compatibility of
// existing reservations and the deliberate retirement of the stale booking RPC.
await adminQuery('select 1');
await db.exec(await fs.readFile(new URL('../supabase/migrations/202612220007_essay_monitoring_intake.sql',import.meta.url),'utf8'));
console.log('Migration OK: 202612220007_essay_monitoring_intake.sql');
await adminQuery(`insert into monitoring_availability_slots(id,starts_at,ends_at,created_by) values
 ('${id(90)}',now()+interval '6 days',now()+interval '6 days 30 minutes','${corr}'),
 ('${id(91)}',now()+interval '7 days',now()+interval '7 days 30 minutes','${corr}'),
 ('${id(92)}',now()+interval '8 days',now()+interval '8 days 30 minutes','${corr}');
 insert into storage.objects(bucket_id,name,metadata) values ('monitoring-essays','${stu}/replacement.pdf','{"mimetype":"application/pdf"}'),('monitoring-essays','${other}/other.pdf','{"mimetype":"application/pdf"}');`);
const intakeBook='select public.book_monitoring_slot_with_intake($1,$2,$3,$4,$5,$6)';
const listIntake='select * from public.list_essay_monitoring_intakes($1::uuid[])';
const replacePdf='select public.student_update_monitoring_pdf($1,$2)';
await login(stu);
const intakeArgs=[id(90),null,'Inclusão digital','correction','Trabalhar a argumentação',id(70)];
await assert.rejects(()=>scalar(intakeBook,[...intakeArgs.slice(0,2),'   ',...intakeArgs.slice(3)]),/tema/);
await assert.rejects(()=>scalar(intakeBook,[...intakeArgs.slice(0,3),'outro',...intakeArgs.slice(4)]),/tipo/);
await assert.rejects(()=>scalar(intakeBook,[id(90),other+'/other.pdf',...intakeArgs.slice(2)]),/PDF/);
await assert.rejects(()=>scalar('select public.book_monitoring_slot_with_pdf($1,$2)',[id(90),stu+'/test.pdf']),/Atualize/);
await scalar(intakeBook,intakeArgs);
let intake=(await db.query(listIntake,[[id(90)]] )).rows[0];assert.equal(intake.topic,'Inclusão digital');assert.equal(intake.kind,'correction');assert.equal(intake.has_pdf,false);assert.equal(intake.preferred_rubric_title,'Modelo ENEM');
await login(other);assert.equal((await db.query(listIntake,[[id(90)]] )).rows.length,0);await assert.rejects(()=>scalar(replacePdf,[id(90),other+'/other.pdf']),/prazo/);
await login(corr);intake=(await db.query(listIntake,[[id(90)]] )).rows[0];assert.equal(intake.goal,'Trabalhar a argumentação');detail=await scalar('select public.get_essay_monitoring_report($1,$2)',[id(90),stu]);assert.equal(detail.intake.topic,'Inclusão digital');
await login(mentor);assert.equal((await db.query(listIntake,[[id(90)]] )).rows[0].topic,'Inclusão digital');
await login(stu);await scalar('select public.student_change_monitoring_booking($1,$2)',[id(90),id(91)]);
intake=(await db.query(listIntake,[[id(91)]] )).rows[0];assert.equal(intake.topic,'Inclusão digital');assert.equal(intake.preferred_rubric_id,id(70));assert.equal(intake.has_pdf,false);
assert.equal(await scalar(replacePdf,[id(91),stu+'/test.pdf']),null);
assert.equal(await scalar(replacePdf,[id(91),stu+'/replacement.pdf']),stu+'/test.pdf');
await assert.rejects(()=>scalar(replacePdf,[id(91),other+'/other.pdf']),/PDF/);
await login(corr);assert.equal(await scalar('select public.monitoring_pdf_path($1)',[id(91)]),stu+'/replacement.pdf');
await login(stu);await adminQuery('select 1');assert.equal(Number(await scalar('select sum(amount_delta) from monitoring_wallet_transactions where student_id=$1',[stu])),1);
await login(stu);await scalar('select public.student_change_monitoring_booking($1,null)',[id(91)]);
await scalar(intakeBook,[id(92),null,'Como construir a tese','conversation','Dúvidas iniciais',null]);
await adminQuery(`update monitoring_availability_slots set starts_at=now()-interval '1 hour',ends_at=now()-interval '30 minutes' where id='${id(92)}'`);
await login(stu);await assert.rejects(()=>scalar(replacePdf,[id(92),stu+'/test.pdf']),/prazo/);
await assert.rejects(()=>db.query('select * from essay_monitoring_intakes'),/permission denied/);
await login(corr);intake=(await db.query(listIntake,[[id(92)]] )).rows[0];assert.equal(intake.kind,'conversation');assert.equal(intake.has_pdf,false);
detail=await scalar('select public.get_essay_monitoring_report($1,$2)',[id(92),stu]);assert.equal(detail.intake.topic,'Como construir a tese');
await adminQuery('select 1');assert.equal(Number(await scalar('select sum(amount_delta) from monitoring_wallet_transactions where student_id=$1',[stu])),1);
console.log('PASS: mandatory intake topic/type, booking without PDF, model suggestion, scope, replacement, rescheduling, cancellation and credit consistency.');
// Reuse the real notification preference and enqueue definitions, with the
// full operational columns needed by the transactional trigger and worker.
await adminQuery(`alter table essays add column status text default 'draft';
 alter table essay_assignments add column id uuid default gen_random_uuid();
 alter table student_general_questions add column id uuid default gen_random_uuid(),add column status text default 'pending',add column subject_id uuid;
 create table interactive_monitor_subjects(monitor_id uuid,subject_id uuid);
 alter table user_notifications add column id uuid default gen_random_uuid(),add column email_status text default 'not_requested',add column email_error text,
 add column created_at timestamptz default now(),add column event_key text,add column email_attempt_count int default 0,
 add column email_claim_until timestamptz,add column email_last_attempt_at timestamptz,add column email_next_attempt_at timestamptz default now(),
 add column email_expires_at timestamptz,add column email_retryable bool default false;
 create unique index notification_event_per_user_idx on user_notifications(user_id,event_key);`);
const prefsSql=await fs.readFile(new URL('../supabase/migrations/202612160002_notification_center.sql',import.meta.url),'utf8');
await db.exec(prefsSql.slice(prefsSql.indexOf('create table'),prefsSql.indexOf('insert into public.notification_preferences')));
const enqueueSql=await fs.readFile(new URL('../supabase/migrations/202612210006_notification_delivery_and_reminders.sql',import.meta.url),'utf8');
await db.exec(enqueueSql.slice(enqueueSql.indexOf('create or replace function public.enqueue_notification('),enqueueSql.indexOf('create or replace function public.enqueue_course_notice(')));
await db.exec(await fs.readFile(new URL('../supabase/migrations/202612220008_professional_notifications_and_messages.sql',import.meta.url),'utf8'));
console.log('Migration OK: 202612220008_professional_notifications_and_messages.sql');
const countNotice=async(uid,kind)=>Number(await scalar("select count(*) from user_notifications where user_id=$1 and notification_type=$2 and email_status='pending'",[uid,kind]));
assert.equal(await countNotice(corr,'professional_appointment'),0);
await adminQuery(`insert into monitoring_availability_slots(id,starts_at,ends_at,created_by) values
 ('${id(100)}',now()+interval '10 days',now()+interval '10 days 30 minutes','${corr}'),
 ('${id(101)}',now()+interval '11 days',now()+interval '11 days 30 minutes','${corr}');
 insert into interactive_monitor_profiles values('${mon}',true);
 insert into interactive_monitor_subjects values('${mon}','${id(102)}');
 insert into corrector_profiles values('${mon}',false);`);
await login(stu);await scalar(intakeBook,[id(100),null,'Tema de teste','conversation',null,null]);
await adminQuery('select 1');assert.equal(await countNotice(corr,'professional_appointment'),1);assert.equal(await countNotice(stu,'professional_appointment'),1);
await login(stu);const threads=(await db.query('select * from public.list_professional_conversations()')).rows;
const thread=threads.find(t=>t.service==='essay_monitoring').id;
await scalar('select public.send_professional_message($1,$2)',[thread,'Posso levar uma redação?']);
await login(other);assert.equal((await db.query('select * from public.professional_conversations')).rows.length,0);
await assert.rejects(()=>scalar('select public.send_professional_message($1,$2)',[thread,'Acesso indevido']),/indisponível/);
await assert.rejects(()=>scalar('select public.ensure_professional_conversation($1,$2,$3)',[other,corr,'essay_monitoring']),/permission denied/);
await login(corr);assert.equal((await db.query('select body from public.professional_conversation_messages where conversation_id=$1',[thread])).rows[0].body,'Posso levar uma redação?');
await scalar('select public.send_professional_message($1,$2)',[thread,'Sim, claro!']);
await adminQuery('select 1');assert.equal(await countNotice(corr,'professional_message'),1);assert.equal(await countNotice(stu,'professional_message'),1);
assert.equal(Number(await scalar("select count(*) from user_notifications where notification_type='professional_message' and (body like '%Posso%' or body like '%claro%')")),0);
await login(stu);await scalar(replacePdf,[id(100),stu+'/test.pdf']);
await adminQuery('select 1');assert.equal(await countNotice(corr,'professional_essay'),1);
await login(stu);await scalar('select public.student_change_monitoring_booking($1,$2)',[id(100),id(101)]);
await adminQuery('select 1');assert.equal(await countNotice(corr,'professional_appointment'),2);assert.equal(await countNotice(stu,'professional_appointment'),2);
await login(stu);await scalar('select public.student_change_monitoring_booking($1,null)',[id(101)]);
await adminQuery('select 1');assert.equal(await countNotice(corr,'professional_appointment'),3);assert.equal(await countNotice(stu,'professional_appointment'),3);
await adminQuery(`insert into essays(id,student_id,title,status) values('${id(103)}','${stu}','Teste','submitted');
 insert into student_general_questions(id,student_id,subject_id,status) values('${id(104)}','${stu}','${id(102)}','pending');
 insert into mentorship_session_requests(id,student_id,mentor_id,requested_at,status) values('${id(105)}','${stu}','${mentor}',now()+interval '1 day','pending');
 insert into private_lesson_requests(id,student_id,teacher_id,requested_at,status) values('${id(106)}','${stu}','${teacher}',now()+interval '4 hours','accepted');
 insert into interactive_monitoring_sessions values('${id(107)}','${mon}','scheduled',now()+interval '3 hours');
 insert into interactive_monitoring_questions values('${id(108)}','${id(107)}','${stu}');`);
assert.equal(await countNotice(corr,'professional_essay'),2);assert.equal(await countNotice(mon,'professional_essay'),0);
assert.equal(await countNotice(mon,'professional_question'),2);assert.equal(await countNotice(mentor,'professional_appointment'),1);
assert.equal(await countNotice(teacher,'professional_appointment'),1);
await login(stu);await assert.rejects(()=>scalar('select public.claim_professional_notification_email()'),/permission denied/);
await adminQuery('select 1');await db.exec('set role service_role');
await scalar('select public.enqueue_professional_appointment_reminders()');await scalar('select public.enqueue_professional_appointment_reminders()');
const claimed=(await db.query('select * from public.claim_professional_notification_email()')).rows;assert.equal(claimed.length,1);assert.equal(claimed[0].email_attempt_count,1);
await adminQuery('select 1');assert.equal(await countNotice(teacher,'professional_reminder'),1);assert.equal(await countNotice(mon,'professional_reminder'),1);
await adminQuery(`update corrector_profiles set is_enabled=false where profile_id='${corr}'`);
await login(corr);assert.equal((await db.query('select * from public.professional_conversations')).rows.length,0);
await login(stu);await assert.rejects(()=>scalar('select public.send_professional_message($1,$2)',[thread,'Oi']),/indisponível/);
console.log('PASS: recipient routing, email queue, booking changes deduplicated, private two-way conversations, scope, disabled professionals, reminders and restricted delivery worker.');
await adminQuery(`update corrector_profiles set is_enabled=true where profile_id='${corr}';`);
for(const m of ['202612180003_mentorship_daily_tasks.sql','202612220010_platform_workflow.sql']){
 await db.exec(await fs.readFile(new URL('../supabase/migrations/'+m,import.meta.url),'utf8'));console.log('Migration OK:',m);
}
// Two wallets, zero-credit denial, no double debit on moving, refund exactly once.
await adminQuery(`insert into essay_credit_transactions(student_id,amount_delta) values('${stu}',1);
 insert into monitoring_wallet_transactions(student_id,amount_delta) values('${stu}',2);
 insert into monitoring_credit_transactions(student_id,amount_delta) values('${stu}',2);
 insert into monitoring_availability_slots(id,starts_at,ends_at,created_by) values
 ('${id(150)}',date_trunc('hour',now())+interval '30 days',date_trunc('hour',now())+interval '30 days 30 minutes','${corr}'),
 ('${id(151)}',date_trunc('hour',now())+interval '31 days',date_trunc('hour',now())+interval '31 days 30 minutes','${corr}'),
 ('${id(152)}',date_trunc('hour',now())+interval '32 days',date_trunc('hour',now())+interval '32 days 30 minutes','${corr}');`);
await login(stu);
await scalar("select public.book_monitoring_slot_with_intake($1,null,'Tema','conversation','',null)",[id(150)]);
assert.equal(Number(await scalar("select balance from public.student_credit_balances() where kind='essay'")),0);
await assert.rejects(()=>scalar("select public.book_monitoring_slot_with_intake($1,null,'Tema','conversation','',null)",[id(152)]),/correção de redação insuficiente/);
await scalar('select public.student_change_monitoring_booking($1,$2)',[id(150),id(151)]);
assert.equal(Number(await scalar("select balance from public.student_credit_balances() where kind='essay'")),0);
await scalar('select public.student_change_monitoring_booking($1,null)',[id(151)]);
assert.equal(Number(await scalar("select balance from public.student_credit_balances() where kind='essay'")),1);
await login(corr);const hour=new Date(Date.now()+35*86400000);hour.setUTCMinutes(0,0,0);
const batch=[{startsAt:hour.toISOString(),available:true},{startsAt:new Date(hour.getTime()+1800000).toISOString(),available:true}];
assert.equal(await scalar('select public.corrector_set_monitoring_slots_batch($1)',[JSON.stringify(batch)]),2);
await login(mentor);
const tasks=[{weekday:1,title:"30 questões",time_period:"evening"},{weekday:2,title:"Revisar matéria",time_period:"morning"}];
assert.equal(await scalar('select public.mentor_save_student_daily_tasks($1,$2)',[id(10),JSON.stringify(tasks)]),2);
await adminQuery('select 1');const saved=(await db.query('select id,weekday,title,time_period,details from mentorship_daily_tasks order by weekday')).rows;
await login(stu);await scalar("select public.student_update_daily_task_status($1,'completed')",[saved[0].id]);
await login(mentor);await scalar('select public.mentor_save_student_daily_tasks($1,$2)',[id(10),JSON.stringify(saved)]);
await adminQuery('select 1');assert.equal(await scalar('select status from mentorship_daily_tasks where id=$1',[saved[0].id]),'completed');
await adminQuery("update mentorship_daily_tasks set checklist_week=checklist_week-7,created_at=now()-interval '14 days'");
await login(mentor);await scalar('select public.rollover_mentorship_commitments($1)',[id(10)]);
await adminQuery('select 1');assert.equal(await scalar('select count(*)::int from mentorship_missed_commitments'),1);
assert.equal(await scalar('select title from mentorship_missed_commitments'),'Revisar matéria');
assert.equal(await scalar("select count(*)::int from mentorship_daily_tasks where status='completed'"),0);
await adminQuery("grant select on public.mentorship_enrollments to authenticated");await login(stu);assert.equal(await scalar('select count(*)::int from mentorship_missed_commitments'),0);
await login(other);await assert.rejects(()=>scalar('select public.rollover_mentorship_commitments($1)',[id(10)]),/Sem acesso/);
console.log('PASS: double-wallet debit and refund, batch calendar, unchanged commitments retained, missed-only history and access controls.');
await db.close();
