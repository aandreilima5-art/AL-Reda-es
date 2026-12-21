"use client";
import Link from "next/link";
import {useState} from "react";
import {CalendarDays,ChevronLeft,ChevronRight,Clock,Video,ArrowUpRight,Check,Plus} from "lucide-react";
import {addDays,dayLabel,monthStart,rangeDays,shiftMonth,timeLabel,weekStart} from "@/lib/student-calendar/dates";
import {CALENDAR_KINDS,type CalendarData,type CalendarEvent,type CalendarKind} from "@/lib/student-calendar/types";
import {updateStudentGoalStatus,updateStudentDailyTaskStatus} from "../mentoria/actions";

const states:Record<string,string>={scheduled:"Agendado",confirmed:"Confirmado",pending:"Pendente",completed:"Concluído",cancelled:"Cancelado",routine:"Rotina semanal",in_progress:"Em andamento",overdue:"Prazo vencido",expired:"Prazo vencido",not_completed:"Não concluída no prazo"};
const weekdays=["Seg","Ter","Qua","Qui","Sex","Sáb","Dom"];
export function EventTime({event:e}:{event:CalendarEvent}) {return <>{e.start?timeLabel(e.start)+(e.end?" – "+timeLabel(e.end):""):"Sem horário fixo"}</>;}
export function CalendarEventDetail({event:e,today}:{event:CalendarEvent;today:string}) {
 const kind=CALENDAR_KINDS[e.kind];
 return <article className="rounded-xl border border-white/10 bg-[#10283d] p-4" style={{borderLeft:"3px solid "+kind.color}}>
  <div className="flex flex-wrap items-start justify-between gap-2"><div className="rsa-calendar-event-label flex items-center gap-2 text-xs font-semibold" style={{"--event-color":kind.color} as React.CSSProperties}><span className="h-2 w-2 rounded-full" style={{background:kind.color}}/>{kind.label}</div>{e.status&&<span className="rounded-full bg-white/[.07] px-2 py-1 text-[10px] text-slate-300">{states[e.status]||e.status}</span>}</div>
  <h3 className="mt-2 font-bold text-white">{e.title}</h3>
  <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-300"><Clock size={13}/><EventTime event={e}/></p>
  {e.detail&&<p className="mt-2 break-words text-xs leading-5 text-slate-400">{e.detail}</p>}
  <div className="mt-3 flex flex-wrap gap-2">
   {e.meeting&&e.day>=today&&e.status!=="cancelled"&&<a href={e.meeting} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg bg-[#20d6a0] px-3 py-2 text-xs font-bold text-[#08283a]"><Video size={14}/>{e.day===today?"Entrar no encontro":"Abrir link do encontro"}</a>}
   {e.recording&&e.day<=today&&<a href={e.recording} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold text-slate-200"><Video size={14}/>Gravação</a>}
   <Link href={e.href} className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10">Ver atividade <ArrowUpRight size={13}/></Link>
   {e.action&&<form action={e.action.type==="goal"?updateStudentGoalStatus:updateStudentDailyTaskStatus}><input type="hidden" name={e.action.type==="goal"?"goal_id":"task_id"} value={e.action.id}/><input type="hidden" name="status" value={e.action.completed?"pending":"completed"}/><button type="submit" className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-3 py-2 text-xs font-semibold text-emerald-200"><Check size={14}/>{e.action.completed?"Reabrir":"Marcar como feita"}</button></form>}
  </div>
 </article>;
}
export default function CalendarView({month,today,initialDay,data}:{month:string;today:string;initialDay:string;data:CalendarData}) {
 const [selected,setSelected]=useState(initialDay);
 const [filter,setFilter]=useState<CalendarKind|"all">("all");
 const first=monthStart(month),next=shiftMonth(month,1)+"-01";
 const calendarStart=weekStart(first),calendarEnd=addDays(weekStart(addDays(next,-1)),7);
 const dates=rangeDays(calendarStart,calendarEnd);
 const events=data.events.filter(e=>filter==="all"||e.kind===filter);
 const groups=new Map<string,CalendarEvent[]>();for(const e of events)groups.set(e.day,[...(groups.get(e.day)||[]),e]);
 const current=groups.get(selected)||[];
 const toMonth=(m:string)=>"/student/calendario?month="+m;
 return <div className="rsa-student-calendar space-y-5">
  <div className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-3xl font-black tracking-tight text-white sm:text-4xl">Meu calendário</h1><p className="mt-1 text-sm text-slate-400">Seus encontros, estudos e prazos em um só lugar.</p></div><details className="group relative"><summary className="flex cursor-pointer list-none items-center gap-2 rounded-xl bg-[#20d6a0] px-4 py-2.5 text-sm font-bold text-[#08283a]"><Plus size={17}/> Agendar</summary><div className="absolute right-0 z-20 mt-2 w-64 space-y-1 rounded-xl border border-white/15 bg-[#10283d] p-2 shadow-xl">{[["Monitoria de redação","/student/monitoria"],["Monitoria interativa","/student/monitoria-interativa"],["Acompanhamento de simulado","/student/acompanhamento"],["Encontro de mentoria","/student/mentoria"],["Aula particular","/student/aulas"]].map(([label,href])=><Link key={href} href={href} className="block rounded-lg p-2.5 text-sm text-slate-200 hover:bg-white/10">{label}</Link>)}</div></details></div>
  {data.errors.length>0&&<p role="alert" className="rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-xs text-amber-200">Não foi possível carregar: {data.errors.join(", ")}. As demais atividades estão disponíveis.</p>}
  {month>shiftMonth(today,2)&&<p className="rounded-xl border border-white/10 bg-[#10283d] p-3 text-xs text-slate-300">Monitorias recorrentes são publicadas com antecedência de até dois meses completos. Outros compromissos já registrados podem aparecer neste período.</p>}
  <div className="flex flex-wrap gap-2" aria-label="Filtrar atividades"><button type="button" aria-pressed={filter==="all"} onClick={()=>setFilter("all")} className={"rounded-full border px-3 py-1.5 text-xs font-semibold "+(filter==="all"?"border-[#69f0c4] bg-[#20d6a0]/15 text-[#69f0c4]":"border-white/15 text-slate-300")}>Tudo</button>{Object.entries(CALENDAR_KINDS).map(([key,v])=><button key={key} type="button" aria-pressed={filter===key} onClick={()=>setFilter(key as CalendarKind)} className={"flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold "+(filter===key?"border-white/60 bg-white/10 text-white":"border-white/10 text-slate-300")}><span className="h-2 w-2 rounded-full" style={{background:v.color}}/>{v.label}</button>)}</div>
  <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(300px,0.45fr)]">
   <section className="overflow-hidden rounded-2xl border border-white/10 bg-[#10283d]">
    <div className="flex items-center justify-between gap-2 p-3 sm:p-5"><div className="flex min-w-0 items-center gap-2"><CalendarDays size={20} className="hidden shrink-0 text-[#69f0c4] sm:block"/><h2 className="text-base font-bold capitalize text-white sm:text-xl">{dayLabel(first,{month:"long",year:"numeric"})}</h2></div><div className="flex items-center gap-1 sm:gap-2"><Link aria-label="Mês anterior" href={toMonth(shiftMonth(month,-1))} className="rounded-lg border border-white/15 p-2 text-slate-200 hover:bg-white/10"><ChevronLeft size={17}/></Link><Link href={toMonth(today.slice(0,7))+"&day="+today} className="rounded-lg border border-white/15 px-2 py-2 text-xs font-semibold text-slate-200 sm:px-3">Hoje</Link><Link aria-label="Próximo mês" href={toMonth(shiftMonth(month,1))} className="rounded-lg border border-white/15 p-2 text-slate-200 hover:bg-white/10"><ChevronRight size={17}/></Link></div></div>
    <div className="grid grid-cols-7 border-t border-white/10 bg-[#0d2236]">{weekdays.map(d=><div key={d} className="py-2 text-center text-[10px] font-semibold text-slate-400 sm:text-xs">{d}</div>)}</div>
    <div className="grid grid-cols-7">{dates.map(d=>{const es=groups.get(d)||[],inside=d.startsWith(month),isSelected=d===selected,isToday=d===today;return <button type="button" key={d} disabled={!inside} onClick={()=>setSelected(d)} aria-label={dayLabel(d)+", "+es.length+" atividades"} aria-pressed={isSelected} className={"min-h-[64px] min-w-0 border-r border-t border-white/10 p-1 text-left text-xs transition sm:min-h-[105px] sm:p-2 "+(!inside?"cursor-default bg-[#0d2236]/70 text-slate-600":isSelected?"bg-[#20d6a0]/12 ring-1 ring-inset ring-[#69f0c4]":"text-slate-100 hover:bg-white/[.05]")}>
     <span className={"inline-flex h-6 w-6 items-center justify-center rounded-full font-semibold "+(isToday?"bg-[#20d6a0] text-[#08283a]":"")}>{Number(d.slice(8))}</span>
     {inside&&<><div className="mt-1 hidden space-y-1 md:block">{es.slice(0,2).map(e=><div key={e.id} className="rsa-calendar-event-label truncate rounded bg-white/[.05] px-1 py-1 text-[10px] font-medium" style={{borderLeft:"2px solid "+CALENDAR_KINDS[e.kind].color,"--event-color":CALENDAR_KINDS[e.kind].color} as React.CSSProperties}>{e.start?timeLabel(e.start)+" ":""}{e.title}</div>)}{es.length>2&&<p className="pl-1 text-[10px] text-slate-400">+{es.length-2} atividades</p>}</div><div className="mt-1 flex flex-wrap gap-0.5 md:hidden">{es.slice(0,5).map(e=><span key={e.id} className="h-1.5 w-1.5 rounded-full" style={{background:CALENDAR_KINDS[e.kind].color}}/>)}{es.length>5&&<span className="text-[9px] text-slate-400">+{es.length-5}</span>}</div></>}
    </button>;})}</div>
   </section>
   <section className="rounded-2xl border border-white/10 bg-[#0d2236] p-4 sm:p-5"><div className="mb-4 flex items-center justify-between gap-2"><div><p className="text-xs font-semibold uppercase tracking-wider text-[#69f0c4]">{selected===today?"Hoje":"Dia selecionado"}</p><h2 className="mt-1 text-lg font-bold capitalize text-white">{dayLabel(selected)}</h2></div><span className="rounded-full border border-white/10 px-2.5 py-1 text-xs text-slate-300">{current.length}</span></div>{current.length>0?<div className="space-y-3">{current.map(e=><CalendarEventDetail key={e.id} event={e} today={today}/>)}</div>:<p className="rounded-xl border border-dashed border-white/15 p-5 text-sm text-slate-400">Nenhuma atividade {filter==="all"?"": "desta categoria "}para este dia.</p>}</section>
  </div>
  <p className="text-xs leading-5 text-slate-500">Horário de Brasília/Recife. O calendário se atualiza conforme os agendamentos e o plano semanal. Rotinas semanais refletem o planejamento atual; encontros sem data definida ainda não aparecem aqui.</p>
 </div>;
}
