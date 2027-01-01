/** Normalized academic indicators. Never infer a score scale or a missing result. */
export type PerformancePoint={id:string;label:string;date:string;score:number;maximum:number;source:string};
export type PerformanceGroup={label:string;correct:number;total:number};
export type Series={label:string;points:PerformancePoint[]};
export function point(id:string,label:string,date:string,score:unknown,maximum:unknown,source:string):PerformancePoint|null{
 const numeric=(v:unknown)=>typeof v==="number"||typeof v==="string"&&v.trim()!==""?Number(v):NaN;
 const s=numeric(score),m=numeric(maximum);
 return Number.isFinite(Date.parse(date))&&Number.isFinite(s)&&Number.isFinite(m)&&m>0&&s>=0&&s<=m?{id,label,date,score:s,maximum:m,source}:null;
}
export const percentage=(p:PerformancePoint)=>p.score/p.maximum*100;
export const round=(n:number)=>Math.round(n*10)/10;
export const monthKey=(date:string)=>new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Recife",year:"numeric",month:"2-digit"}).format(new Date(date)).slice(0,7);
export const ordered=(points:PerformancePoint[])=>[...points].sort((a,b)=>Date.parse(a.date)-Date.parse(b.date)||a.id.localeCompare(b.id));
export function monthly(points:PerformancePoint[]){
 const months=new Map<string,{sum:number;count:number}>();
 for(const p of points){const key=monthKey(p.date),m=months.get(key)||{sum:0,count:0};m.sum+=percentage(p);m.count++;months.set(key,m);}
 return new Map([...months].sort(([a],[b])=>a.localeCompare(b)).map(([key,m])=>[key,{value:round(m.sum/m.count),count:m.count}]));
}
export function combineGroups(groups:PerformanceGroup[]){
 const map=new Map<string,PerformanceGroup>();
 for(const g of groups){
  if(!g.label||!Number.isFinite(g.total)||!Number.isFinite(g.correct)||g.total<=0||g.correct<0||g.correct>g.total)continue;
  const prior=map.get(g.label)||{label:g.label,total:0,correct:0};prior.total+=g.total;prior.correct+=g.correct;map.set(g.label,prior);
 }
 return [...map.values()].sort((a,b)=>a.correct/a.total-b.correct/b.total||b.total-a.total);
}
export function filterPoints(points:PerformancePoint[],period:string,today=new Date()){
 if(period==="all")return ordered(points);
 const months=period==="3"?3:period==="12"?12:6;
 const now=monthKey(today.toISOString()),[year,month]=now.split("-").map(Number);
 const start=new Date(Date.UTC(year,month-months,1)).toISOString().slice(0,7);
 return ordered(points.filter(p=>monthKey(p.date)>=start&&monthKey(p.date)<=now));
}
