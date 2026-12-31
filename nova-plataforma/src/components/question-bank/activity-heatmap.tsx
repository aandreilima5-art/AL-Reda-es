"use client";
import {useEffect,useState} from "react";
import {ChevronLeft,ChevronRight,RefreshCw} from "lucide-react";
import {loadQuestionHeatmap} from "@/app/student/questoes/actions";
import {activityIntensity,calendarDays,dateLabel,HEATMAP_GREEN,monthLabel,QUESTION_HEATMAP_EVENT,recifeToday,shiftMonth,WEEKDAYS,type ActivityDay} from "@/lib/question-bank/heatmap";

export default function ActivityHeatmap({initialToday}:{initialToday:string}){
 const [today,setToday]=useState(initialToday),[month,setMonth]=useState(initialToday.slice(0,7)),[selected,setSelected]=useState(initialToday);
 const [snapshot,setSnapshot]=useState<{month:string;rows:ActivityDay[]}|null>(null),[error,setError]=useState(false),[retry,setRetry]=useState(0);
 useEffect(()=>{
  let active=true,request=0;
  async function load(){
   const id=++request;setError(false);
   try{
    const result=await loadQuestionHeatmap(month);
    if(!active||id!==request)return;
    if(result.error){setError(true);return;}
    setSnapshot({month,rows:result.rows||[]});
   }catch{if(active&&id===request)setError(true);}
  }
  void load();
  const onActivity=()=>{
   const now=recifeToday();
   setToday(now);
   // A new day/month at midnight should follow the current month, not change historical months.
   if(month===today.slice(0,7)&&now.slice(0,7)!==month){setMonth(now.slice(0,7));setSelected(now);return;}
   if(month===now.slice(0,7))void load();
  };
  window.addEventListener(QUESTION_HEATMAP_EVENT,onActivity);
  return ()=>{active=false;window.removeEventListener(QUESTION_HEATMAP_EVENT,onActivity);};
 },[month,retry,today]);
 const loaded=snapshot?.month===month;
 const {days,weeks,max}=calendarDays(month,loaded&&snapshot?snapshot.rows:[],today);
 const detail=days.find(d=>d.date===selected&&!d.future);
 const current=month===today.slice(0,7);
 function navigate(offset:number){
  const next=shiftMonth(month,offset);
  if(next>today.slice(0,7)||next<"2000-01")return;
  setMonth(next);setSelected(next===today.slice(0,7)?today:next+"-01");setError(false);
 }
 const tone=(value:number)=>value?"color-mix(in srgb, var(--rsa-palette-heatmap, "+HEATMAP_GREEN+") "+value+"%, #ffffff)":"#ffffff";
 return <aside aria-label="Minha constância no banco de questões" className="rsa-work-panel order-first w-full max-w-[270px] shrink-0 self-start md:order-last rounded-2xl border border-[var(--rsa-line)] p-3">
  <h2 className="text-sm font-semibold">Minha constância</h2>
  <div className="mt-1 flex items-center justify-between gap-1">
   <button type="button" onClick={()=>navigate(-1)} disabled={month==="2000-01"} aria-label="Mês anterior" className="grid h-7 w-7 place-items-center rounded-md hover:bg-[var(--rsa-accent-soft)] disabled:opacity-30"><ChevronLeft size={15}/></button>
   <span className="text-xs font-medium tabular-nums" aria-live="polite">{monthLabel(month)}</span>
   <button type="button" onClick={()=>navigate(1)} disabled={current} aria-label="Próximo mês" className="grid h-7 w-7 place-items-center rounded-md hover:bg-[var(--rsa-accent-soft)] disabled:opacity-30"><ChevronRight size={15}/></button>
  </div>
  <div className="mt-1 flex justify-center">
   <div className="grid items-center gap-[3px]" style={{gridTemplateColumns:"31px repeat("+weeks+", 17px)",gridTemplateRows:"repeat(7, 17px)"}} aria-busy={!loaded&&!error}>
    {WEEKDAYS.map((label,i)=><span key={label} className="text-[10px] leading-none text-[var(--rsa-muted)]" style={{gridColumn:1,gridRow:i+1}}>{label}</span>)}
    {days.map(d=>{
     const description=dateLabel(d.date)+" — "+(d.future?"dia futuro":!loaded?"dados indisponíveis":d.count+" "+(d.count===1?"questão":"questões"));
     return <button key={d.date} type="button" disabled={d.future||!loaded} onClick={()=>setSelected(d.date)} title={description} aria-label={description} aria-pressed={selected===d.date&&!d.future&&loaded} className="relative h-[17px] w-[17px] rounded-[3px] border border-black/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-default" style={{gridColumn:d.week+2,gridRow:d.weekday+1,backgroundColor:tone(activityIntensity(d.count,max)),opacity:d.future ? 0.45 : !loaded ? 0.45 : 1,outline:selected===d.date&&loaded&&!d.future?"1px solid var(--rsa-text)":undefined,outlineOffset:1}}/>;
    })}
   </div>
  </div>
  <div className="mt-2 flex items-center justify-end gap-[3px] text-[10px] text-[var(--rsa-muted)]">
   <span>Menos</span>{[0,25,50,75,100].map(v=><span aria-hidden="true" key={v} className="h-[10px] w-[10px] rounded-[2px] border border-black/15" style={{backgroundColor:tone(v)}}/>)}<span>Mais</span>
  </div>
  <div className="mt-2 min-h-[20px] border-t border-[var(--rsa-line)] pt-2 text-xs">
   {error?<button type="button" className="flex items-center gap-1 text-[var(--rsa-muted)] underline" onClick={()=>setRetry(v=>v+1)}><RefreshCw size={12}/> Recarregar atividade</button>:!loaded?<span className="text-[var(--rsa-muted)]">Carregando atividade…</span>:detail?<div className="flex items-center justify-between gap-2" aria-live="polite"><span className="text-[var(--rsa-muted)]">{dateLabel(detail.date).slice(0,5)}</span><strong>{detail.count} {detail.count===1?"questão":"questões"}</strong></div>:<span className="text-[var(--rsa-muted)]">Selecione um dia.</span>}
  </div>
 </aside>;
}
