import fs from "node:fs/promises";
import assert from "node:assert/strict";
const {PGlite}=await import(process.env.PGLITE_MODULE||"@electric-sql/pglite");
const db=new PGlite();
const id=n=>n.toString(16).padStart(8,"0")+"-0000-4000-8000-000000000000";
const [student,other,corrector,otherCorrector,admin,keep,duplicate,assigned,foreign,returned,resubmitted,unpaid,oldAssignment,newAssignment,oldCorrection,draftCorrection]=Array.from({length:16},(_,i)=>id(i+1));
await db.exec(`
create role anon;create role authenticated;create schema auth;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
create type essay_status as enum('draft','submitted','assigned','in_review','returned','cancelled');
create type assignment_status as enum('active','completed','cancelled');
create table profiles(id uuid primary key,role text,full_name text);
create table courses(id uuid primary key,title text);
create table essays(id uuid primary key,student_id uuid,course_id uuid,title text,status essay_status,submission_count int,submitted_at timestamptz,submission_text text,storage_path text);
create table essay_assignments(id uuid default gen_random_uuid() primary key,essay_id uuid,corrector_id uuid,status assignment_status,assigned_by uuid,assigned_at timestamptz default now(),completed_at timestamptz,cancelled_at timestamptz);
create table essay_corrections(id uuid primary key,essay_id uuid,assignment_id uuid,corrector_id uuid,status text,completed_at timestamptz);
create table essay_credit_transactions(id uuid default gen_random_uuid() primary key,student_id uuid,essay_id uuid,transaction_type text,amount_delta int,description text,idempotency_key text unique,created_by uuid);
create function public.is_admin() returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=auth.uid() and role='admin')$$;
create function public.is_corrector_account(target uuid) returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=target and role='corrector')$$;
create function public.is_public_corrector(target uuid) returns boolean language sql stable security definer set search_path='' as $$select public.is_corrector_account(target)$$;
create function public.is_assigned_corrector(target uuid) returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.essay_assignments where essay_id=target and corrector_id=auth.uid() and status='active')$$;
grant usage on schema auth to authenticated;
grant select on public.essays,public.essay_credit_transactions,public.essay_assignments to authenticated;
grant select,update on public.essay_corrections to authenticated;
insert into profiles values ('${student}','student','Aluno A'),('${other}','student','Aluno B'),('${corrector}','corrector','Corretor A'),('${otherCorrector}','corrector','Corretor B'),('${admin}','admin','Admin');
insert into essays(id,student_id,title,status,submission_count,submitted_at,submission_text) values
  ('${keep}','${student}','Tema X','submitted',1,now(),'original'),
  ('${duplicate}','${student}','Tema X','submitted',1,now(),'original'),
  ('${assigned}','${student}','Tema X','in_review',1,now()-interval '1 hour','original'),
  ('${foreign}','${other}','Tema X','submitted',1,now(),'original'),
  ('${returned}','${student}','Tema X','returned',1,now()-interval '3 days','original'),
  ('${resubmitted}','${student}','Tema Y','assigned',2,now()-interval '1 hour','revisão'),
  ('${unpaid}','${student}','Tema Z','submitted',1,now(),'sem débito');
insert into essay_credit_transactions(student_id,essay_id,transaction_type,amount_delta,description,idempotency_key)
select student_id,id,'debit',-1,'envio','essay:'||id::text||':submission:'||submission_count::text from essays where id<>'${unpaid}';
insert into essay_credit_transactions(student_id,essay_id,transaction_type,amount_delta,description,idempotency_key) values
 ('${student}','${resubmitted}','debit',-1,'tentativa anterior','essay:${resubmitted}:submission:1');
insert into essay_assignments(id,essay_id,corrector_id,status,assigned_at) values
 ('${oldAssignment}','${resubmitted}','${corrector}','completed',now()-interval '3 days'),
 ('${newAssignment}','${resubmitted}','${corrector}','active',now()-interval '30 minutes'),
 ('${id(30)}','${assigned}','${corrector}','active',now()-interval '30 minutes');
insert into essay_corrections values
 ('${oldCorrection}','${resubmitted}','${oldAssignment}','${corrector}','completed',now()-interval '2 days'),
 ('${draftCorrection}','${assigned}','${id(30)}','${corrector}','in_progress',null);
`);
const migration=await fs.readFile(new URL("../supabase/migrations/202612230004_essay_cancellation_refunds.sql",import.meta.url),"utf8");
await db.exec(migration);await db.exec(migration);
const login=async uid=>{await db.exec("reset role");await db.query("select set_config('test.uid',$1,false)",[uid]);await db.exec("set role authenticated");};
const scalar=async(sql,args=[])=>Object.values((await db.query(sql,args)).rows[0])[0];
const countRefund=()=>scalar("select count(*)::int from essay_credit_transactions where transaction_type='refund'");
const status=e=>scalar("select status from essays where id=$1",[e]);
const request=e=>scalar("select request_essay_cancellation($1,'Envio duplicado')",[e]);
const cancel=e=>scalar("select admin_cancel_essay($1,'Envio duplicado')",[e]);
const resolve=(r,approve)=>scalar("select admin_resolve_essay_cancellation($1,$2,'Decisão administrativa')",[r,approve]);
const bulk=(keeper,targets)=>scalar("select admin_cancel_duplicate_essays($1,$2,'Envios duplicados')",[keeper,targets]);
await login(student);await assert.rejects(()=>request(duplicate),/exclusivo/);await assert.rejects(()=>cancel(duplicate),/administração/);
assert.equal(await scalar("select count(*)::int from essay_cancellation_requests"),0);
await login(otherCorrector);await assert.rejects(()=>request(assigned),/não pode/);
await login(corrector);
const r=await request(assigned);assert.equal(await request(assigned),r);assert.equal(await countRefund(),0);
await assert.rejects(()=>db.query("update essay_corrections set status='completed' where id=$1",[draftCorrection]),/cancelamento pendente/);
await assert.rejects(()=>resolve(r,true),/administração/);
const queued=await request(duplicate);
assert.equal(await scalar("select count(*)::int from list_shared_essay_queue() where essay_id=$1",[duplicate]),0);
await assert.rejects(()=>scalar("select claim_shared_essay($1)",[duplicate]),/não está mais disponível/);
await login(admin);assert.equal(await resolve(r,false),0);assert.equal(await countRefund(),0);
assert.equal(await status(assigned),"in_review");
assert.equal(await resolve(queued,true),1);assert.equal(await resolve(queued,true),0);assert.equal(await cancel(duplicate),0);assert.equal(await status(duplicate),"cancelled");assert.equal(await countRefund(),1);
const groups=await scalar("select admin_essay_duplicate_candidates()");assert.equal(groups.length,1);assert.equal(groups[0].essays.length,3);
await assert.rejects(()=>bulk(keep,[assigned,foreign]),/mesmo aluno/);assert.equal(await status(assigned),"in_review");assert.equal(await countRefund(),1);
assert.equal(await bulk(keep,[assigned]),1);assert.equal(await status(keep),"submitted");assert.equal(await status(assigned),"cancelled");assert.equal(await scalar("select status from essay_assignments where essay_id=$1",[assigned]),"cancelled");
assert.equal(await bulk(keep,[assigned]),0);assert.equal(await countRefund(),2);
await assert.rejects(()=>cancel(returned),/em andamento/);
await assert.rejects(()=>cancel(unpaid),/débito/);
assert.equal(await cancel(resubmitted),1);assert.equal(await status(resubmitted),"returned");assert.equal(await scalar("select status from essay_corrections where id=$1",[oldCorrection]),"completed");assert.equal(await countRefund(),3);
await login(student);assert.equal(await scalar("select count(*)::int from essay_cancellation_requests"),0);
await login(otherCorrector);assert.equal(await scalar("select count(*)::int from essay_cancellation_requests"),0);
console.log("Essay cancellation SQL: migration reapply, authorization, pending hold, reject, exact refund, repeated approval, bulk atomicity, completed protection and previous correction passed.");
const directMigration=await fs.readFile(new URL("../supabase/migrations/202612240001_corrector_direct_essay_cancellation.sql",import.meta.url),"utf8");
await db.exec("reset role");
await db.exec(directMigration);await db.exec(directMigration);
const direct=(e,reason="Imagem incorreta")=>scalar("select corrector_cancel_essay($1,$2)",[e,reason]);
const newEssay=id(40), newAssign=id(41),newCorrection=id(42);
await db.exec(`
insert into essays(id,student_id,title,status,submission_count,submitted_at,submission_text) values
 ('${newEssay}','${student}','Novo tema','assigned',1,now(),'original');
insert into essay_credit_transactions(student_id,essay_id,transaction_type,amount_delta,description,idempotency_key)
 values('${student}','${newEssay}','debit',-1,'envio','essay:${newEssay}:submission:1');
insert into essay_assignments(id,essay_id,corrector_id,status) values ('${newAssign}','${newEssay}','${corrector}','active');
insert into essay_corrections values ('${newCorrection}','${newEssay}','${newAssign}','${corrector}','in_progress',null);
`);
await login(student);await assert.rejects(()=>direct(keep),/exclusivo/);
await login(otherCorrector);await assert.rejects(()=>direct(newEssay),/não pode/);
await login(corrector);await assert.rejects(()=>direct(keep,""),/motivo/);
assert.equal(await direct(keep),1);assert.equal(await direct(keep),0);
assert.equal(await status(keep),"cancelled");
assert.equal(await scalar("select count(*)::int from essay_cancellation_requests where essay_id=$1 and decided_by=$2 and status='approved' and decision_reason='Imagem incorreta'",[keep,corrector]),1);
assert.equal(await direct(newEssay,"Envio duplicado"),1);
assert.equal(await status(newEssay),"cancelled");
await assert.rejects(()=>db.query("update essay_corrections set status='completed' where id=$1",[newCorrection]),/não está mais ativa/);
await assert.rejects(()=>direct(unpaid),/débito/);
await assert.rejects(()=>direct(returned),/não pode|em andamento/);
assert.equal(await countRefund(),5);
await login(otherCorrector);assert.equal(await scalar("select count(*)::int from essay_cancellation_requests where essay_id=$1",[keep]),0);
await login(admin);assert.equal(await scalar("select count(*)::int from essay_cancellation_requests where status='approved'"),5);
console.log("Direct cancellation: professional scope, justification, single refund, cancellation history, and stale correction rejection passed.");
await db.close();
