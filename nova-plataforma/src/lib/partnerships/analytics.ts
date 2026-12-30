export type Result={id:string;student_id:string;title:string;type:"written"|"video";date:string;score:number|null;maximum:number|null;criteria:{title:string;score:number;max:number}[];feedback:string};
export type Submission={id:string;student_id:string;title:string;status:string;created_at:string;submitted_at:string|null;partner_theme_id:string|null};
export type Student={user_id:string;name:string;class_id:string|null};
export type Credit={student_id:string;amount_delta:number;created_at:string};
export const localDay=(date:string|Date)=>new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Recife",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(date));
export function currentMonth(){return localDay(new Date()).slice(0,7);}
export function validMonth(value:string|null|undefined){return value==="all"||(/^\d{4}-(0[1-9]|1[0-2])$/.test(value||"")&&Number(value?.slice(0,4))>=2000&&Number(value?.slice(0,4))<=2100)?value!:"all";}
export function inMonth(date:string,month:string){return month==="all"||localDay(date).startsWith(month);}
export const monthLabel=(month:string)=>month==="all"?"Todo o histórico":month.slice(5)+"/"+month.slice(0,4);
const numeric=(v:unknown)=>typeof v==="number"||typeof v==="string"&&v.trim()!==""?Number(v):NaN;
export function normalizeScore(row:Record<string,unknown>,max:unknown){
 const score=numeric(row.score),maximum=numeric(max);
 const criteria=(Array.isArray(row.criterion_scores)?row.criterion_scores:[]).flatMap(c=>{
  if(!c||typeof c!=="object")return [];
  const s=numeric(c.score),m=numeric(c.max_score);
  return Number.isFinite(s)&&Number.isFinite(m)&&m>0&&s>=0&&s<=m&&typeof c.title==="string"?[{title:c.title,score:s,max:m}]:[];
 });
 const valid=Number.isFinite(score)&&Number.isFinite(maximum)&&maximum>0&&score>=0&&score<=maximum;
 return {score:valid?score:null,maximum:valid?maximum:null,criteria};
}
export function scorePercent(r:Result){return r.score!==null&&r.maximum!==null?r.score/r.maximum*100:null;}
export function summarize(results:Result[]){
 const latest=new Map<string,Result>();const first=new Map<string,Result>();const competencies=new Map<string,{total:number;count:number}>();
 const ordered=[...results].sort((a,b)=>a.date.localeCompare(b.date));
 for(const r of ordered){if(scorePercent(r)===null)continue;if(!first.has(r.student_id))first.set(r.student_id,r);latest.set(r.student_id,r);}
 for(const r of latest.values())for(const c of r.criteria){const key=c.title;const old=competencies.get(key)||{total:0,count:0};old.total+=c.score/c.max*100;old.count++;competencies.set(key,old);}
 const average=latest.size?[...latest.values()].reduce((s,r)=>s+scorePercent(r)!,0)/latest.size:null;
 const comparable=[...latest.values()].filter(r=>first.get(r.student_id)!==r);
 const evolution=comparable.length?comparable.reduce((s,r)=>s+scorePercent(r)!-scorePercent(first.get(r.student_id)!)!,0)/comparable.length:null;
 return {average,evolution,latest,first,competencies:[...competencies.entries()].map(([title,v])=>({title,average:v.total/v.count,count:v.count})).sort((a,b)=>a.average-b.average)};
}
export function reportRows(students:Student[],results:Result[],submissions:Submission[],essayCredits:Credit[],videoCredits:Credit[],month:string){
 return students.map(student=>{
  const id=student.user_id, evaluated=results.filter(r=>r.student_id===id&&inMonth(r.date,month));
  const sent=submissions.filter(s=>s.student_id===id&&inMonth(s.submitted_at||s.created_at,month));
  const pending=submissions.filter(s=>s.student_id===id&&["submitted","assigned","in_review"].includes(s.status));
  const stats=summarize(evaluated);
  const wallet=(rows:Credit[])=>{
   const own=rows.filter(r=>r.student_id===id);
   return {balance:own.reduce((n,r)=>n+r.amount_delta,0),debited:own.filter(r=>r.amount_delta<0&&inMonth(r.created_at,month)).reduce((n,r)=>n-r.amount_delta,0)};
  };
  return {...student,sent:sent.length,pending:pending.length,written:evaluated.filter(r=>r.type==="written").length,video:evaluated.filter(r=>r.type==="video").length,latest:stats.latest.get(id)||null,evolution:stats.evolution,essay:wallet(essayCredits),monitoring:wallet(videoCredits)};
 });
}
