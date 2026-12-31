"use client";
import {useMemo,useState} from "react";
import {CalendarDays,ChevronLeft,ChevronRight} from "lucide-react";

export type AgendaEvent={event_id:string;service:string;starts_at:string;ends_at:string;state:string;label:string};
const styles:Record<string,string>={redacao:"border-violet-400/50 bg-violet-100 text-violet-900",mentoria:"border-teal-400/50 bg-teal-100 text-teal-900",simulado:"border-amber-400/50 bg-amber-100 text-amber-900",individual:"border-blue-400/50 bg-blue-100 text-blue-900",interativa:"border-indigo-400/50 bg-indigo-100 text-indigo-900",aula:"border-pink-400/50 bg-pink-100 text-pink-900",bloqueio:"border-slate-400/50 bg-slate-200 text-slate-900"};
const labels:Record<string,string>={redacao:"Redação",mentoria:"Mentoria",simulado:"Simulados",individual:"Individual",interativa:"Interativa",aula:"Aulas",bloqueio:"Pessoal"};
const states:Record<string,string>={available:"Disponível",booked:"Reservado",pending:"Aguardando confirmação",blocked:"Bloqueado"};
const key=(value:string)=>new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Recife",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(value));
const time=(value:string)=>new Date(value).toLocaleTimeString("pt-BR",{timeZone:"America/Recife",hour:"2-digit",minute:"2-digit"});
function days(start:string,n:number){return Array.from({length:n},(_,i)=>{const d=new Date(start+"T12:00:00-03:00");d.setUTCDate(d.getUTCDate()+i);return key(d.toISOString());});}
export default function UnifiedCalendar({events,from,compact=false}:{events:AgendaEvent[];from:string;compact?:boolean}){
 const [week,setWeek]=useState(0),[service,setService]=useState("all");
 const dates=days(from,21),weekDates=dates.slice(week*7,week*7+7);
 const visible=useMemo(()=>events.filter(e=>service==="all"||e.service===service),[events,service]);
 const filters=Object.keys(labels).filter(k=>events.some(e=>e.service===k));
 return <section className="rounded-2xl border border-[var(--rsa-line)] bg-[var(--rsa-surface)] p-4 sm:p-5">
  <div className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-2"><CalendarDays size={20}/><h2 className="font-bold">Agenda unificada</h2></div><div className="flex items-center gap-2"><button type="button" disabled={week===0} aria-label="Semana anterior" onClick={()=>setWeek(w=>w-1)} className="rounded-lg border p-1.5 disabled:opacity-30"><ChevronLeft size={18}/></button><span className="text-xs font-semibold">{weekDates[0].slice(8)}/{weekDates[0].slice(5,7)} — {weekDates[6].slice(8)}/{weekDates[6].slice(5,7)}</span><button type="button" disabled={week===2} aria-label="Próxima semana" onClick={()=>setWeek(w=>w+1)} className="rounded-lg border p-1.5 disabled:opacity-30"><ChevronRight size={18}/></button></div></div>
  <div className="mt-3 flex flex-wrap gap-1.5"><button onClick={()=>setService("all")} className={"rounded-full border px-3 py-1.5 text-xs font-semibold "+(service==="all"?"rsa-action":"border-[var(--rsa-line)]")}>Todos</button>{filters.map(c=><button key={c} onClick={()=>setService(c)} className={"rounded-full border px-3 py-1.5 text-xs font-semibold "+(service===c?styles[c]:"border-[var(--rsa-line)]")}>{labels[c]}</button>)}</div>
  {!events.length?<p className="mt-4 p-4 text-sm text-[var(--rsa-muted)]">Nenhum horário ou atendimento nas próximas três semanas.</p>:<div className={"mt-4 grid gap-2 "+(compact?"grid-cols-1 sm:grid-cols-2 lg:grid-cols-7":"grid-cols-1 sm:grid-cols-2 xl:grid-cols-7")}>{weekDates.map(d=>{
   const list=visible.filter(e=>key(e.starts_at)===d);
   return <div key={d} className="min-w-0 rounded-xl border border-[var(--rsa-line)] bg-[var(--rsa-surface-2)] p-2"><h3 className="mb-2 text-xs font-bold capitalize">{new Date(d+"T12:00:00-03:00").toLocaleDateString("pt-BR",{timeZone:"America/Recife",weekday:"short",day:"2-digit"})}</h3>{!list.length?<p className="py-1 text-xs text-[var(--rsa-muted)]">Livre</p>:<div className="space-y-1.5">{list.map(e=><div key={e.service+":"+e.event_id+":"+e.state} className={"rounded-lg border p-2 "+(styles[e.service]||styles.bloqueio)}><p className="text-xs font-bold tabular-nums">{time(e.starts_at)}–{time(e.ends_at)}</p><p className="mt-0.5 break-words text-xs font-semibold">{e.label}</p><p className="mt-0.5 text-[10px]">{states[e.state]||e.state}{e.state==="available"&&events.some(o=>o.service!==e.service&&Date.parse(o.starts_at)<Date.parse(e.ends_at)&&Date.parse(o.ends_at)>Date.parse(e.starts_at))?" · conflito, oculto para alunos":""}</p></div>)}</div>}</div>
  })}</div>}
  <p className="mt-3 text-xs text-[var(--rsa-muted)]">Horário de Recife. Apenas horários do serviço selecionado e sem conflitos são oferecidos aos alunos.</p>
 </section>;
}
