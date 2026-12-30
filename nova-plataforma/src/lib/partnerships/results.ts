import "server-only";
import type {createSupabaseAdminClient} from "@/lib/supabase/admin";
export type Result={id:string;student_id:string;title:string;type:"written"|"video";date:string;score:number;maximum:number;criteria:{title:string;score:number;max:number}[];feedback:string};
const number=(v:unknown)=>typeof v==="number"||typeof v==="string"?Number(v):NaN;
function normalized(row:Record<string,unknown>,max:unknown){
 const score=number(row.score),maximum=number(max);
 if(!Number.isFinite(score)||!Number.isFinite(maximum)||maximum<=0||score<0||score>maximum)return null;
 const criteria=(Array.isArray(row.criterion_scores)?row.criterion_scores:[]).flatMap(c=>{
  const s=number(c.score),m=number(c.max_score);
  return Number.isFinite(s)&&Number.isFinite(m)&&m>0&&typeof c.title==="string"?[{title:c.title,score:s,max:m}]:[];
 });
 return {score,maximum,criteria};
}
// Only call with student IDs obtained from a verified institution/class scope.
export async function loadResults(db:ReturnType<typeof createSupabaseAdminClient>,ids:string[],feedback:boolean){
 const results:Result[]=[];const submissions:{id:string;student_id:string;title:string;status:string;created_at:string;submitted_at:string|null;partner_theme_id:string|null}[]=[];
 for(let i=0;i<ids.length;i+=50){
  const chunk=ids.slice(i,i+50);
  for(let start=0;;start+=500){
   const {data,error}=await db.from("essays").select("id,student_id,title,status,created_at,submitted_at,partner_theme_id,essay_corrections(id,status,score,criterion_scores,rubric_snapshot,completed_at,general_feedback)").in("student_id",chunk).neq("status","draft").neq("status","cancelled").order("id").range(start,start+499);
   if(error)throw new Error("Falha ao consultar redações.");
   for(const e of data||[]){
    submissions.push({id:e.id,student_id:e.student_id,title:e.title,status:e.status,created_at:e.created_at,submitted_at:e.submitted_at,partner_theme_id:e.partner_theme_id});
    if(e.status!=="returned")continue;
    const c=(e.essay_corrections||[]).filter(c=>c.status==="completed").sort((a,b)=>String(b.completed_at).localeCompare(String(a.completed_at)))[0];
    if(!c)continue;const values=normalized(c,c.rubric_snapshot?.max_score);
    if(values)results.push({id:e.id,student_id:e.student_id,title:e.title,type:"written",date:c.completed_at||e.created_at,...values,feedback:feedback?(c.general_feedback||""):""});
   }
   if(!data||data.length<500)break;
  }
  for(let start=0;;start+=500){
   const {data,error}=await db.from("essay_monitoring_feedback").select("booking_id,student_id,title,score,score_max,criterion_scores,feedback,published_at").in("student_id",chunk).eq("published",true).order("booking_id").range(start,start+499);
   if(error)throw new Error("Falha ao consultar monitorias.");
   for(const r of data||[]){const values=normalized(r,r.score_max);if(values)results.push({id:r.booking_id,student_id:r.student_id,title:r.title||"Monitoria",type:"video",date:r.published_at,...values,feedback:feedback?(r.feedback||""):""});}
   if(!data||data.length<500)break;
  }
 }
 return {submissions,results:results.sort((a,b)=>a.date.localeCompare(b.date))};
}
export function scorePercent(r:Result){return r.score/r.maximum*100;}
export function summarize(results:Result[]){
 const latest=new Map<string,Result>();const first=new Map<string,Result>();const competencies=new Map<string,{total:number;count:number}>();
 for(const r of results){if(!first.has(r.student_id))first.set(r.student_id,r);latest.set(r.student_id,r);}
 for(const r of latest.values())for(const c of r.criteria){const key=c.title;const old=competencies.get(key)||{total:0,count:0};old.total+=c.score/c.max*100;old.count++;competencies.set(key,old);}
 const average=latest.size?[...latest.values()].reduce((s,r)=>s+scorePercent(r),0)/latest.size:null;
 const comparable=[...latest.values()].filter(r=>first.get(r.student_id)!==r);
 const evolution=comparable.length?comparable.reduce((s,r)=>s+scorePercent(r)-scorePercent(first.get(r.student_id)!),0)/comparable.length:null;
 return {average,evolution,latest,first,competencies:[...competencies.entries()].map(([title,v])=>({title,average:v.total/v.count,count:v.count})).sort((a,b)=>a.average-b.average)};
}
