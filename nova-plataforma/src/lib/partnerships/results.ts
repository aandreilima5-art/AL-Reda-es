import "server-only";
import type {createSupabaseAdminClient} from "@/lib/supabase/admin";
import {normalizeScore,type Result,type Submission,type Credit} from "./analytics";
export {summarize,scorePercent} from "./analytics";
export type {Result} from "./analytics";
// Only call with student IDs obtained from a verified institution/class scope.
export async function loadResults(db:ReturnType<typeof createSupabaseAdminClient>,ids:string[],feedback:boolean){
 const results:Result[]=[];const submissions:Submission[]=[];
 for(let i=0;i<ids.length;i+=50){
  const chunk=ids.slice(i,i+50);
  for(let start=0;;start+=500){
   const {data,error}=await db.from("essays").select("id,student_id,title,status,created_at,submitted_at,partner_theme_id,essay_corrections(id,status,score,criterion_scores,rubric_snapshot,completed_at,general_feedback)").in("student_id",chunk).neq("status","draft").neq("status","cancelled").order("id").range(start,start+499);
   if(error)throw new Error("Falha ao consultar redações.");
   for(const e of data||[]){
    submissions.push({id:e.id,student_id:e.student_id,title:e.title,status:e.status,created_at:e.created_at,submitted_at:e.submitted_at,partner_theme_id:e.partner_theme_id});
    if(e.status!=="returned")continue;
    const c=(e.essay_corrections||[]).filter(c=>c.status==="completed").sort((a,b)=>String(b.completed_at).localeCompare(String(a.completed_at)))[0];
    if(!c)continue;const values=normalizeScore(c,c.rubric_snapshot?.max_score);
    results.push({id:e.id,student_id:e.student_id,title:e.title,type:"written",date:c.completed_at||e.created_at,...values,feedback:feedback?(c.general_feedback||""):""});
   }
   if(!data||data.length<500)break;
  }
  for(let start=0;;start+=500){
   const {data,error}=await db.from("essay_monitoring_feedback").select("booking_id,student_id,title,score,score_max,criterion_scores,feedback,improvements,next_steps,published_at,updated_at").in("student_id",chunk).eq("published",true).order("booking_id").range(start,start+499);
   if(error)throw new Error("Falha ao consultar monitorias.");
   for(const r of data||[]){const values=normalizeScore(r,r.score_max);results.push({id:r.booking_id,student_id:r.student_id,title:r.title||"Monitoria",type:"video",date:r.published_at||r.updated_at,...values,feedback:feedback?[r.feedback,r.improvements&&"Pontos de melhora: "+r.improvements,r.next_steps&&"Próximos passos: "+r.next_steps].filter(Boolean).join("\n\n"):""});}
   if(!data||data.length<500)break;
  }
 }
 return {submissions,results:results.sort((a,b)=>a.date.localeCompare(b.date))};
}
// Paginate the real credit ledgers; one video appointment may debit both wallets.
export async function loadCredits(db:ReturnType<typeof createSupabaseAdminClient>,ids:string[]){
 async function ledger(table:"essay_credit_transactions"|"monitoring_wallet_transactions"){
  const rows:Credit[]=[];
  for(let i=0;i<ids.length;i+=50)for(let offset=0;;offset+=500){
   const {data,error}=await db.from(table).select("student_id,amount_delta,created_at").in("student_id",ids.slice(i,i+50)).order("id").range(offset,offset+499);
   if(error)throw Error("Falha ao consultar créditos institucionais.");
   rows.push(...(data||[]));
   if(!data||data.length<500)break;
  }
  return rows;
 }
 const [essays,monitoring]=await Promise.all([ledger("essay_credit_transactions"),ledger("monitoring_wallet_transactions")]);
 return {essays,monitoring};
}
