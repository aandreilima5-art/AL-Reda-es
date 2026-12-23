"use client";

import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { getAccompanimentSlots, saveAccompanimentSlotsBatch } from "./actions";

type Slot = { id: string; starts_at: string; ends_at: string; status: "available" | "booked" };
type Draft = { startsAt: string; available: boolean };
const DAYS = ["Segunda","Terça","Quarta","Quinta","Sexta","Sábado","Domingo"];
const HOURS = Array.from({length:34},(_,i)=>({hour:5+Math.floor(i/2),minute:(i%2)*30}));
const pad = (n:number) => String(n).padStart(2,"0");
const recifeDay = () => new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Recife",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
function addDays(day:string, count:number) {
  const date = new Date(day+"T00:00:00Z");
  date.setUTCDate(date.getUTCDate()+count);
  return date.toISOString().slice(0,10);
}
function mondayOf(day:string) {return addDays(day,-((new Date(day+"T00:00:00Z").getUTCDay()+6)%7));}
function dateLabel(day:string, year=false) {
  return new Date(day+"T00:00:00Z").toLocaleDateString("pt-BR",{timeZone:"UTC",day:"2-digit",month:year?"short":"2-digit",...(year?{year:"numeric"}:{})});
}
function slotTime(day:string,hour=0,minute=0) {return day+"T"+pad(hour)+":"+pad(minute)+":00-03:00";}
const secondary = "inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--rsa-line)] bg-[var(--rsa-surface)] px-3 py-2 text-sm font-semibold disabled:opacity-40 hover:bg-[var(--rsa-accent-soft)]";

export default function AccompanimentCalendar() {
  const [week,setWeek]=useState(()=>mondayOf(recifeDay()));
  const [dayIndex,setDayIndex]=useState(()=>((new Date(recifeDay()+"T00:00:00Z").getUTCDay()+6)%7));
  const [view,setView]=useState<"week"|"day">("week");
  const [slots,setSlots]=useState<Slot[]>([]);
  const [drafts,setDrafts]=useState<Record<string,Draft>>({});
  const [loadedWeek,setLoadedWeek]=useState("");
  const [loading,setLoading]=useState(true);
  const [message,setMessage]=useState<{text:string;error?:boolean}|null>(null);
  const [pending,startTransition]=useTransition();
  const days=useMemo(()=>DAYS.map((_,i)=>addDays(week,i)),[week]);
  const load=useCallback(async (isCurrent: () => boolean = () => true)=>{
    setLoading(true);setMessage(null);
    try {
      const result=await getAccompanimentSlots(slotTime(week),slotTime(addDays(week,7)));
      if(isCurrent()){setSlots(result);setDrafts({});setLoadedWeek(week);}
      return true;
    } catch(e) {
      if(isCurrent())setMessage({text:e instanceof Error?e.message:"Não foi possível carregar a agenda.",error:true});
      return false;
    } finally{if(isCurrent())setLoading(false);}
  },[week]);
  useEffect(()=>{let current=true;void load(()=>current);return()=>{current=false;};},[load]);
  const count=Object.keys(drafts).length;
  const canEdit=loadedWeek===week&&!loading&&!pending;
  const moveWeek=(n:number)=>{if(!count&&!pending){setMessage(null);setWeek(prev=>addDays(prev,n*7));}};
  const slotMap=useMemo(()=>new Map(slots.map(s=>[new Date(s.starts_at).getTime(),s])),[slots]);
  const changeSlot=(day:string,hour:number,minute:number,existing?:Slot)=>{
    if(!canEdit)return;
    const key=slotTime(day,hour,minute);
    if(new Date(key).getTime()<=Date.now()||existing?.status==="booked")return;
    setDrafts(prev=>{
      const next={...prev};
      const available=!(prev[key]?.available ?? Boolean(existing));
      if(available===Boolean(existing))delete next[key];else next[key]={startsAt:key,available};
      return next;
    });
    setMessage(null);
  };
  const save=()=>{
    const changes=Object.values(drafts);
    if(!changes.length||!canEdit)return;
    startTransition(async()=>{
      try{
        await saveAccompanimentSlotsBatch(changes);
        setDrafts({});
        setLoadedWeek("");
        const refreshed=await load();
        if(refreshed)setMessage({text:"Todos os horários foram salvos."});
      }catch(e){setMessage({text:e instanceof Error?e.message:"Não foi possível salvar os horários.",error:true});}
    });
  };
  const cell=(i:number,hour:number,minute:number,daily=false)=>{
    const date=days[i], key=slotTime(date,hour,minute), instant=new Date(key).getTime(), slot=slotMap.get(instant), draft=drafts[key];
    const available=draft?.available??Boolean(slot);
    const past=instant<=Date.now();
    const state=slot?.status==="booked"?"Reservado":draft?(available?"Liberar":"Bloquear"):past?"Passado":available?"Livre":"Não liberado";
    const style=slot?.status==="booked"?"bg-amber-50":draft?"bg-violet-100":past?"rsa-calendar-past":available?"bg-green-50":"bg-[var(--rsa-surface)] hover:bg-[var(--rsa-accent-soft)]";
    return <button key={key} type="button" disabled={!canEdit||past||slot?.status==="booked"} onClick={()=>changeSlot(date,hour,minute,slot)} aria-label={DAYS[i]+" "+pad(hour)+":"+pad(minute)+" — "+state} aria-pressed={available} className={"rounded-lg border border-[var(--rsa-line)] text-xs font-medium disabled:cursor-not-allowed "+(daily?"min-h-14 p-2":"m-1 min-h-9 p-1")+" "+style}>
      {daily?<><span className="block font-semibold tabular-nums">{pad(hour)}:{pad(minute)}</span><span className="mt-0.5 block text-[11px]">{state}</span></>:state==="Não liberado"?"+":state==="Passado"?"—":state}
    </button>;
  };
  return <div className="space-y-4">
    <div className="rsa-work-panel space-y-4 rounded-2xl border p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><p className="flex items-center gap-1.5 text-xs text-[var(--rsa-muted)]"><CalendarDays size={14}/> Semana selecionada · horário de Recife</p><p className="mt-1 text-lg font-semibold">{dateLabel(week,true)} – {dateLabel(days[6],true)}</p></div>
        <div className="flex flex-wrap gap-2">
          <button aria-label="Semana anterior" disabled={pending||!!count} onClick={()=>moveWeek(-1)} className={secondary}><ChevronLeft size={17}/></button>
          <button disabled={pending||!!count} onClick={()=>{setWeek(mondayOf(recifeDay()));setDayIndex((new Date(recifeDay()+"T00:00:00Z").getUTCDay()+6)%7);}} className={secondary}>Esta semana</button>
          <button aria-label="Próxima semana" disabled={pending||!!count} onClick={()=>moveWeek(1)} className={secondary}><ChevronRight size={17}/></button>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--rsa-line)] pt-4">
        <p className="text-sm text-[var(--rsa-muted)]">{count?count+" alterações aguardando salvamento.":"Nenhuma alteração pendente."}</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={pending||!count} onClick={()=>{setDrafts({});setMessage(null);}} className={secondary}>Descartar</button>
          <button type="button" disabled={!canEdit||!count} onClick={save} className="rsa-action rounded-lg px-4 py-2.5 text-sm font-semibold disabled:opacity-40">{pending?"Salvando...":"Salvar todos os horários"}</button>
        </div>
      </div>
      {message&&<p role={message.error?"alert":"status"} className={"rounded-lg p-3 text-sm "+(message.error?"bg-red-50":"bg-green-50")}>{message.text}</p>}
      {count>0&&<p className="text-xs text-[var(--rsa-muted)]">Salve ou descarte as alterações antes de sair desta semana.</p>}
    </div>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap gap-2 text-xs"><span className="rounded-md bg-green-50 px-2 py-1">Livre</span><span className="rounded-md bg-amber-50 px-2 py-1">Reservado</span><span className="rounded-md bg-violet-100 px-2 py-1">Não salvo</span><span className="rounded-md border border-[var(--rsa-line)] px-2 py-1">Não liberado</span></div>
      <div className="hidden gap-1 rounded-lg border border-[var(--rsa-line)] bg-[var(--rsa-surface)] p-1 sm:flex">{(["week","day"] as const).map(v=><button key={v} aria-pressed={view===v} onClick={()=>setView(v)} className={"rounded-md px-3 py-1.5 text-xs font-semibold "+(view===v?"rsa-action":"text-[var(--rsa-muted)]")}>{v==="week"?"Semana":"Dia"}</button>)}</div>
    </div>
    {loading||loadedWeek!==week?<div className="rsa-work-panel rounded-2xl border p-8 text-center text-sm text-[var(--rsa-muted)]">{loading?"Carregando agenda...":<button onClick={()=>void load()} className={secondary}>Tentar novamente</button>}</div>:<>
      <div className={view==="day"?"block":"block sm:hidden"}>
        <div className="rsa-work-panel rounded-2xl border p-3 sm:p-4">
          <div className="grid grid-cols-7 gap-1">{days.map((day,i)=><button key={day} aria-pressed={dayIndex===i} aria-label={DAYS[i]+" "+dateLabel(day)} onClick={()=>setDayIndex(i)} className={"min-w-0 rounded-lg border border-[var(--rsa-line)] px-1 py-2 text-center "+(dayIndex===i?"rsa-week-selected":"bg-[var(--rsa-surface-2)]")}><span className="block text-[10px] font-semibold">{DAYS[i].slice(0,3)}</span><span className="block text-xs tabular-nums">{day.slice(-2)}</span></button>)}</div>
          <p className="my-3 text-sm font-semibold">{DAYS[dayIndex]}, {dateLabel(days[dayIndex])}</p>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-6">{HOURS.map(({hour,minute})=>cell(dayIndex,hour,minute,true))}</div>
        </div>
      </div>
      {view==="week"&&<div className="rsa-work-panel hidden max-h-[65vh] overflow-auto rounded-2xl border sm:block">
        <div className="min-w-[690px]">
          <div className="sticky top-0 z-10 grid grid-cols-[60px_repeat(7,minmax(0,1fr))] border-b border-[var(--rsa-line)] bg-[var(--rsa-surface-2)]">
            <div className="p-3 text-xs text-[var(--rsa-muted)]">Hora</div>{days.map((day,i)=><div key={day} className="border-l border-[var(--rsa-line)] px-1 py-2 text-center"><p className="text-xs font-semibold">{DAYS[i]}</p><p className="mt-0.5 text-xs text-[var(--rsa-muted)]">{dateLabel(day)}</p></div>)}
          </div>
          {HOURS.map(({hour,minute})=><div key={hour+":"+minute} className="grid grid-cols-[60px_repeat(7,minmax(0,1fr))] border-b border-[var(--rsa-line)] last:border-0"><div className="flex items-center justify-center text-xs tabular-nums text-[var(--rsa-muted)]">{pad(hour)}:{pad(minute)}</div>{days.map((_,i)=>cell(i,hour,minute))}</div>)}
        </div>
      </div>}
    </>}
    <p className="text-xs text-[var(--rsa-muted)]">Cada horário tem 30 minutos. Horários passados e reservados não podem ser alterados.</p>
  </div>;
}
