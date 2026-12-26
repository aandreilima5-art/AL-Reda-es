import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const {PGlite}=await import(process.env.PGLITE_MODULE||'@electric-sql/pglite');
const db=new PGlite();
const id=n=>n.toString(16).padStart(8,'0')+'-0000-4000-8000-000000000000';
const [student,other,mentor,admin,account,monitor,subject]=[1,2,3,4,5,6,7].map(id);
await db.exec(`
create role anon;create role authenticated;create schema auth;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
create table profiles(id uuid primary key,role text,full_name text default 'Aluno');
create function public.is_admin() returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=auth.uid() and role='admin')$$;
create function public.pedagogical_scopes(target uuid) returns text[] language sql stable security definer set search_path='' as $$select case when auth.uid()='${mentor}' and target='${student}' then array['mentorship'] when auth.uid()='${monitor}' and target='${student}' then array['simulado'] else array[]::text[] end$$;
create table private_lesson_subjects(id uuid primary key,name text,is_active bool);
create table corrector_profiles(profile_id uuid,is_enabled bool);
create table mentor_profiles(profile_id uuid,is_enabled bool);
create table accompaniment_monitor_profiles(profile_id uuid,is_enabled bool);
create table interactive_monitor_profiles(profile_id uuid,is_enabled bool);
create table private_teacher_profiles(profile_id uuid,is_enabled bool);
create table course_instructors(instructor_id uuid,active bool);
create schema storage;
create table storage.buckets(id text primary key,name text,public bool,file_size_limit int,allowed_mime_types text[]);
create table storage.objects(id uuid default gen_random_uuid() primary key,bucket_id text,name text);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as $$select string_to_array(name,'/')$$;
grant usage on schema storage,auth to authenticated;
grant select,insert on storage.objects to authenticated;
insert into profiles(id,role) values('${student}','student'),('${other}','student'),('${mentor}','mentor'),('${admin}','admin'),('${account}','account'),('${monitor}','corrector');
insert into private_lesson_subjects values('${subject}','Matemática',true);
insert into mentor_profiles values('${mentor}',true);
insert into accompaniment_monitor_profiles values('${monitor}',true);
`);
await db.exec(`
create table mentorship_enrollments(student_id uuid,mentor_id uuid,status text);
insert into mentorship_enrollments values('${student}','${mentor}','active');
create table interactive_monitor_subjects(monitor_id uuid,subject_id uuid);
insert into interactive_monitor_profiles values('${monitor}',true);
insert into interactive_monitor_subjects values('${monitor}','${subject}');
create table private_lesson_teacher_subjects(teacher_id uuid,subject_id uuid,is_active bool);
create table notification_preferences(notification_type text primary key,label text,description text,email_enabled bool default false,in_app_enabled bool default true);
create table user_notifications(id uuid default gen_random_uuid(),user_id uuid,event_key text,notification_type text,title text,body text,href text,in_app_visible bool,email_status text,email_expires_at timestamptz,unique(user_id,event_key));
`);
const notificationMigration=await fs.readFile(new URL('../supabase/migrations/202612210006_notification_delivery_and_reminders.sql',import.meta.url),'utf8');
await db.exec(notificationMigration.slice(notificationMigration.indexOf('create or replace function public.enqueue_notification('),notificationMigration.indexOf('create or replace function public.enqueue_course_notice(')));
await db.exec(await fs.readFile(new URL('../supabase/migrations/202612230001_question_bank.sql',import.meta.url),'utf8'));
await db.exec(await fs.readFile(new URL('../supabase/migrations/202612230002_question_diagnostics.sql',import.meta.url),'utf8'));
const login=async uid=>{await db.exec('reset role');await db.query("select set_config('test.uid',$1,false)",[uid]);await db.exec('set role authenticated');};
const scalar=async(sql,args=[])=>Object.values((await db.query(sql,args)).rows[0])[0];

const nature=id(8),humanas=id(9),monitorNature=id(10),disabled=id(11),emptyMonitor=id(12);
await db.exec(`
alter table private_lesson_subjects add column monitoring_area text;
update private_lesson_subjects set monitoring_area='matematica';
insert into private_lesson_subjects values('${nature}','Biologia',true,'natureza'),('${humanas}','História',true,'humanas');
insert into profiles(id,role) values('${monitorNature}','corrector'),('${disabled}','corrector'),('${emptyMonitor}','corrector');
insert into interactive_monitor_profiles values('${monitorNature}',true),('${disabled}',false),('${emptyMonitor}',true);
insert into interactive_monitor_subjects values('${monitorNature}','${nature}'),('${disabled}','${nature}');
create table student_general_questions(subject_id uuid,subject_name text,title text,status text,student_id uuid,created_at timestamptz default now());
insert into student_general_questions(subject_id,subject_name,title,status,student_id) values
 ('${subject}','Matemática','Porcentagem','pending','${student}'),
 ('${nature}','Biologia','Genética','pending','${student}'),
 ('${nature}','Biologia','genetica','answered','${other}'),
 ('${humanas}','História','República','pending','${student}');
`);
await login(admin);
const legacy=await scalar("select qb_add_topic($1,'Porcentagem','Descontos')",[subject]);
await db.exec('reset role');
await db.exec(await fs.readFile(new URL('../supabase/migrations/202612260001_monitor_intelligence_and_topics.sql',import.meta.url),'utf8'));
await login(admin);
const parent=await scalar("select qb_add_topic($1,'PORCENTAGEM','')",[subject]);
assert.notEqual(parent,legacy);
assert.equal(await scalar("select qb_add_topic($1,' porcentagem ',' DESCONTOS ')",[subject]),legacy);
const genetics=await scalar("select qb_add_topic($1,'Genética','Mendel')",[nature]);
const republic=await scalar("select qb_add_topic($1,'República','')",[humanas]);
const items=[
 {subject_id:subject,topic_id:legacy,stem:'Quanto vale 20% de 100?'},
 {subject_id:nature,topic_id:genetics,stem:'Questão sobre a primeira lei de Mendel'},
 {subject_id:humanas,topic_id:republic,stem:'Questão sobre a República brasileira'},
].map(i=>({...i,kind:'multiple',difficulty:'medium',options:['A','B'],correct_index:1,explanation:'Resolução',source_kind:'original',source_reference:'Equipe'}));
await scalar('select qb_upsert_questions($1)',[JSON.stringify(items)]);
const pending=await scalar("select qb_staff_questions('pending')");
for(const q of pending)await scalar("select qb_review($1,'published')",[q.id]);
const mathId=pending.find(q=>q.subject_id===subject).id;
const bioId=pending.find(q=>q.subject_id===nature).id;
const histId=pending.find(q=>q.subject_id===humanas).id;
await login(student);
for(const q of pending)await scalar("select qb_answer($1,'0')",[q.id]);
await scalar("select qb_answer($1,'1')",[mathId]); // later retry must not replace first response
await assert.rejects(()=>scalar('select qb_monitor_intelligence()'),/monitores/);
await assert.rejects(()=>scalar("select qb_add_topic($1,'Sem permissão','')",[subject]),/não pode/);
await login(other);
await scalar("select qb_answer($1,'0')",[mathId]);
await login(admin);
await scalar('select qb_save_diagnostic_config(2,2,60)');
assert.equal((await scalar("select qb_question_diagnostics('all')")).length,3);
await login(monitor);
const newTopic=await scalar("select qb_add_topic($1,'Funções','Afim')",[subject]);
assert.ok(newTopic);
const catalog=await scalar('select qb_catalog()');
assert.deepEqual(catalog.topic_write_subject_ids,[subject]);
assert.ok(catalog.topics.some(t=>t.subject_id===subject&&t.name==='Funções'&&t.subtopic===''));
await assert.rejects(()=>scalar("select qb_add_topic($1,'Não permitido','')",[nature]),/não pode/);
let data=await scalar('select qb_monitor_intelligence()');
assert.deepEqual(data.subjects.map(d=>d.id),[subject]);
assert.equal(data.totals.attempted,2);
assert.equal(data.totals.correct,0);
assert.equal(data.totals.wrong,2);
assert.equal(data.totals.students,2);
assert.equal(data.totals.collective_alerts,1);
assert.equal(data.alerts[0].question_id,mathId);
assert.ok(data.groups.every(g=>g.subject_id===subject));
assert.deepEqual(data.doubts.map(d=>d.subject_id),[subject]);
assert.equal(data.totals.doubts,1);
assert.ok(!JSON.stringify(data).includes(student));
await assert.rejects(()=>scalar('select qb_monitor_intelligence($1)',[nature]),/não autorizada/);
assert.deepEqual(await scalar("select qb_question_diagnostics('all','',0,$1)",[histId]),[]);
assert.deepEqual((await scalar("select qb_question_diagnostics('all')")).map(d=>d.question_id),[mathId]);
await login(monitorNature);
data=await scalar('select qb_monitor_intelligence($1,30)',[nature]);
assert.equal(data.totals.attempted,1);
assert.equal(data.totals.doubts,2);
assert.equal(data.doubts[0].question_count,2);
assert.equal(data.doubts[0].pending_count,1);
assert.equal(data.groups[0].subject_id,nature);
assert.deepEqual(await scalar("select qb_question_diagnostics('all','',0,$1)",[mathId]),[]);
await login(disabled);await assert.rejects(()=>scalar('select qb_monitor_intelligence()'),/monitores/);
await login(emptyMonitor);data=await scalar('select qb_monitor_intelligence()');assert.deepEqual(data.subjects,[]);assert.equal(data.totals.attempted,0);
assert.deepEqual(await scalar("select qb_question_diagnostics('all')"),[]);
await db.exec('reset role');
await db.query("delete from interactive_monitor_subjects where monitor_id=$1",[monitorNature]);
await login(monitorNature);
assert.deepEqual((await scalar('select qb_monitor_intelligence()')).subjects,[]);
await assert.rejects(()=>scalar('select qb_monitor_intelligence($1)',[nature]),/não autorizada/);
await db.close();
console.log('PASS: hierarchical topic creation, idempotent legacy migration, role and subject restrictions, first responses, scoped alerts and doubts, disabled and revoked monitors.');
