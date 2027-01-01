import type {Result,Submission} from "./analytics";
import {point,type PerformancePoint} from "../academic-performance";
export function partnerPerformance(results:Result[],submissions:Submission[],simulationThemes:Set<string>){
 const links=new Map(submissions.map(s=>[s.id,s.partner_theme_id]));
 const essays:PerformancePoint[]=[],simulations:PerformancePoint[]=[];
 for(const r of results){
  const isSim=r.type==="written"&&simulationThemes.has(links.get(r.id)||"");
  const p=point(r.type+":"+r.id,r.title,r.date,r.score,r.maximum,isSim?"Simulado institucional de redação":r.type==="video"?"Monitoria de redação":"Correção escrita");
  if(p)(isSim?simulations:essays).push(p);
 }
 return {essays,simulations};
}
