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
create table mentorship_enrollments(id uuid primary key default gen_random_uuid(),student_id uuid,mentor_id uuid,status text);
create table mentorship_goals(id uuid,title text,enrollment_id uuid,status text,due_date date);
create table mentorship_sessions(id uuid primary key default gen_random_uuid(),enrollment_id uuid,scheduled_at timestamptz,duration_minutes int,status text,updated_at timestamptz default now());
create table mentorship_session_requests(id uuid primary key default gen_random_uuid(),enrollment_id uuid,mentor_id uuid,student_id uuid,requested_at timestamptz,duration_minutes int,status text,session_id uuid,updated_at timestamptz default now());
create table mentorship_weekly_availability(mentor_id uuid,weekday int,active bool,starts_at time,ends_at time,slot_minutes int);
create table monitoring_availability_slots(id uuid primary key default gen_random_uuid(),starts_at timestamptz unique,ends_at timestamptz,status text default 'available' check(status in ('available','booked','cancelled')),created_by uuid,booked_by uuid,corrector_confirmed_at timestamptz,cancelled_at timestamptz,cancellation_reason text);
create table accompaniment_availability_slots(id uuid primary key default gen_random_uuid(),monitor_id uuid,starts_at timestamptz,ends_at timestamptz,status text default 'available' check(status in ('available','booked')),booked_by uuid,unique(monitor_id,starts_at));
create table accompaniment_bookings(id uuid primary key default gen_random_uuid(),slot_id uuid unique references accompaniment_availability_slots(id),student_id uuid,monitor_id uuid,status text default 'scheduled',student_notes text,score int,monitor_feedback text,simulado_path text,wallet_transaction_id uuid,updated_at timestamptz default now());
create table essays(id uuid primary key,student_id uuid,title text);
create table essay_assignments(essay_id uuid,corrector_id uuid,status text);
create table essay_corrections(id uuid,essay_id uuid,score numeric,status text,completed_at timestamptz,general_feedback text,criterion_scores jsonb);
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
for(const t of ['essay_credit_transactions','monitoring_wallet_transactions','monitoring_credit_transactions','mentorship_credit_transactions','accompaniment_wallet_transactions','private_lesson_wallet_transactions','interactive_monitoring_wallet_transactions'])await db.exec(`create table ${t}(id uuid primary key default gen_random_uuid(),student_id uuid,amount_delta integer,transaction_type text,description text,idempotency_key text unique,created_by uuid,session_id uuid)`);
await db.exec(`create function public.book_monitoring_slot(uuid) returns uuid language sql as $$select null::uuid$$;`);
for(const m of ['202612200001_simulado_exam_diagnostics.sql','202612220001_pedagogical_profile.sql','202612220002_student_booking_changes.sql','202612220003_professional_rooms.sql','202612220004_essay_monitoring_history.sql','202612220005_essay_monitoring_feedback.sql']){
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
console.log('PASS: separate public/draft feedback, private notes, grade in performance, no accidental publication, owner-only read, unchanged wallets.');
console.log('PASS: monitoring history, linked report, update, score scale, privacy, future/cancelled restrictions and untouched credits.');
console.log('PASS: booking + refund + reschedule, PDF scope, private notes and assessment, reusable room access, mentorship/lesson cancel.');
await db.close();
