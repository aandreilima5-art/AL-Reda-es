import "server-only";
import type {createSupabaseServerClient} from "@/lib/supabase/server";
import type {Stats} from "@/lib/question-bank/types";
import type {DiagnosticGroup} from "@/components/simulado/types";
import {point,ordered,combineGroups,type PerformancePoint,type PerformanceGroup} from "./academic-performance";
import {normalizeScore} from "./partnerships/analytics";
type DB=Awaited<ReturnType<typeof createSupabaseServerClient>>;
const valid=(p:PerformancePoint|null):p is PerformancePoint=>p!==null;
export function pointsFromRuns(stats:Stats|null,limit=50){return (stats?.runs||[]).filter(r=>r.status==="finished"&&r.result).slice(0,limit).map(r=>point("run:"+r.id,r.title,r.finished_at||r.created_at,r.result!.correct,r.result!.correct+r.result!.wrong+r.result!.blank,"Simulado ou lista digital")).filter(valid);}
export type EssayData={points:PerformancePoint[];competencies:PerformanceGroup[];error:boolean};
/** Own-account queries use the authenticated client and explicit student scope. */
export async function loadOwnEssayPerformance(db:DB,studentId:string,limit=100):Promise<EssayData>{
 const [written,video]=await Promise.all([
  db.from("essay_corrections").select("essay_id,score,completed_at,rubric_snapshot,criterion_scores,essays!inner(title,student_id,status)").eq("essays.student_id",studentId).eq("essays.status","returned").eq("status","completed").order("completed_at",{ascending:false}).limit(limit),
  db.from("essay_monitoring_feedback").select("booking_id,title,score,score_max,published_at,rubric_snapshot,criterion_scores").eq("student_id",studentId).eq("published",true).order("published_at",{ascending:false}).limit(limit)
 ]);
 const seen=new Set<string>(),entries:{p:PerformancePoint;criteria:ReturnType<typeof normalizeScore>["criteria"]}[]=[];
 for(const r of written.data||[]){
  if(seen.has(r.essay_id))continue;seen.add(r.essay_id);
  const e=Array.isArray(r.essays)?r.essays[0]:r.essays;
  const data=normalizeScore(r,r.rubric_snapshot?.max_score);
  const p=point("essay:"+r.essay_id,e?.title||"Redação",r.completed_at,data.score,data.maximum,"Correção escrita · "+(r.rubric_snapshot?.title||"Modelo registrado"));
  if(p)entries.push({p,criteria:data.criteria});
 }
 for(const r of video.data||[]){
  const data=normalizeScore(r,r.score_max);
  const p=point("video:"+r.booking_id,r.title||"Monitoria de redação",r.published_at,data.score,data.maximum,"Monitoria · "+(r.rubric_snapshot?.title||"Modelo registrado"));
  if(p)entries.push({p,criteria:data.criteria});
 }
 entries.sort((a,b)=>Date.parse(a.p.date)-Date.parse(b.p.date));
 const latest=entries[entries.length-1];
 return {points:entries.map(e=>e.p),competencies:latest?.criteria.map(c=>({label:c.title,correct:c.score,total:c.max}))||[],error:!!(written.error||video.error)};
}
export async function loadOwnSimulationPerformance(db:DB,studentId:string,stats:Stats|null,limit=60){
 const [auto,manual]=await Promise.all([
  db.from("simulado_auto_submissions").select("id,exam_id,exam_title,question_count,correct_count,annulled_count,groups,created_at").eq("student_id",studentId).order("created_at",{ascending:false}).limit(limit),
  db.from("simulado_diagnostics").select("booking_id,exam_id,exam_title,question_count,correct_count,annulled_count,groups,updated_at,accompaniment_bookings!inner(status)").eq("student_id",studentId).eq("accompaniment_bookings.status","completed").order("updated_at",{ascending:false}).limit(limit)
 ]);
 // An automatically corrected card can also be the basis of a monitor's diagnostic.
 // Keep the automatic chart and monitor diagnostics separate rather than counting both as attempts.
 const cards:PerformancePoint[]=(auto.data||[]).map(r=>point("card:"+r.id,r.exam_title,r.created_at,r.correct_count,r.question_count-r.annulled_count,"Conferência de gabarito")).filter(valid);
 const meetings:PerformancePoint[]=(manual.data||[]).map(r=>point("monitor:"+r.booking_id,r.exam_title,r.updated_at,r.correct_count,r.question_count-r.annulled_count,"Diagnóstico do monitor")).filter(valid);
 const runs=pointsFromRuns(stats,limit);
 const latest=[...(auto.data||[]).map(r=>({date:r.created_at,groups:r.groups,label:r.exam_title})),...(manual.data||[]).map(r=>({date:r.updated_at,groups:r.groups,label:r.exam_title}))].sort((a,b)=>Date.parse(b.date)-Date.parse(a.date))[0];
 const groups=(Array.isArray(latest?.groups)?latest.groups:[]) as DiagnosticGroup[];
 return {cards:ordered(cards),meetings:ordered(meetings),runs:ordered(runs),discipline:combineGroups(groups.map(g=>({label:g.discipline,correct:g.correct,total:g.total-g.annulled}))),topics:combineGroups(groups.map(g=>({label:[g.discipline,g.topic,g.subtopic].filter(Boolean).join(" · "),correct:g.correct,total:g.total-g.annulled}))),diagnosticTitle:latest?.label||"",error:!!(auto.error||manual.error)};
}
