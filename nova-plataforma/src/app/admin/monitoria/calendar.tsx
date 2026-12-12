"use client";

import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { getMonitoringSlots, setMonitoringSlot } from "./actions";

type Slot = { id: string; starts_at: string; ends_at: string; status: "available" | "booked" };
const DAYS = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];
const pad = (n: number) => String(n).padStart(2, "0");
function localIso(date: Date) {
  const offset = -date.getTimezoneOffset();
  const sign = offset >= 0 ? "+" : "-";
  return date.getFullYear()+"-"+pad(date.getMonth()+1)+"-"+pad(date.getDate())+"T"+pad(date.getHours())+":"+pad(date.getMinutes())+":00"+sign+pad(Math.floor(Math.abs(offset)/60))+":"+pad(Math.abs(offset)%60);
}
function mondayOf(date: Date) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay()+6)%7));
  return d;
}
function weekLabel(date: Date) {
  const end = new Date(date); end.setDate(end.getDate()+6);
  return date.toLocaleDateString("pt-BR",{day:"2-digit",month:"short"})+" – "+end.toLocaleDateString("pt-BR",{day:"2-digit",month:"short",year:"numeric"});
}

export default function MonitoringCalendar() {
  const [week,setWeek] = useState(() => mondayOf(new Date()));
  const [slots,setSlots] = useState<Slot[]>([]);
  const [loading,setLoading] = useState(true);
  const [message,setMessage] = useState("");
  const [pending,startTransition] = useTransition();
  const end = useMemo(() => { const d=new Date(week); d.setDate(d.getDate()+7); return d; },[week]);
  const load = useCallback(async () => {
    setLoading(true); setMessage("");
    try { setSlots(await getMonitoringSlots(localIso(week),localIso(end))); }
    catch(e) { setMessage(e instanceof Error ? e.message : "Não foi possível carregar a agenda."); }
    finally { setLoading(false); }
  },[week,end]);
  useEffect(() => { void load(); },[load]);

  const toggle = (dayIndex:number, hour:number, minute:number, existing?:Slot) => {
    const date=new Date(week); date.setDate(date.getDate()+dayIndex); date.setHours(hour,minute,0,0);
    if(date.getTime() <= Date.now()) { setMessage("Só é possível liberar horários futuros."); return; }
    startTransition(async () => {
      try {
        await setMonitoringSlot(localIso(date),!existing);
        await load();
      } catch(e) { setMessage(e instanceof Error ? e.message : "Não foi possível alterar o horário."); }
    });
  };
  const slotMap = useMemo(() => new Map(slots.map(s=>[new Date(s.starts_at).getTime(),s])),[slots]);
  const hours = Array.from({length:32},(_,i)=>({hour:6+Math.floor(i/2),minute:(i%2)*30}));
  const moveWeek=(amount:number)=>setWeek(prev=>{const d=new Date(prev);d.setDate(d.getDate()+amount*7);return d;});

  return <div className="mt-8">
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#e1e7df] bg-white p-4">
      <div><p className="text-xs font-semibold uppercase tracking-wider text-[#668173]">Semana selecionada</p><p className="mt-1 font-semibold text-[#174638]">{weekLabel(week)}</p></div>
      <div className="flex gap-2"><button onClick={()=>moveWeek(-1)} className="rounded-lg border border-[#dce4dc] px-3 py-2 text-sm">← Anterior</button><button onClick={()=>setWeek(mondayOf(new Date()))} className="rounded-lg border border-[#dce4dc] px-3 py-2 text-sm">Esta semana</button><button onClick={()=>moveWeek(1)} className="rounded-lg bg-[#174638] px-3 py-2 text-sm font-semibold text-white">Próxima →</button></div>
    </div>
    <div className="mt-4 flex flex-wrap items-center gap-4 text-xs text-[#68756d]"><span className="flex items-center gap-2"><i className="h-3 w-3 rounded bg-[#dcefe3]"/>Disponível</span><span className="flex items-center gap-2"><i className="h-3 w-3 rounded border border-[#dce4dc] bg-white"/>Não liberado</span><span>Os horários reservados ficarão bloqueados.</span></div>
    {message ? <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{message}</p>:null}
    {loading ? <p className="p-8 text-center text-sm text-[#68756d]">Carregando agenda...</p> :
      <div className="mt-4 overflow-x-auto rounded-2xl border border-[#e1e7df] bg-white">
        <div className="min-w-[900px]">
          <div className="grid grid-cols-[76px_repeat(7,minmax(0,1fr))] border-b border-[#e7ece6] bg-[#f8faf7]">
            <div className="p-3 text-xs text-[#879187]">Hora</div>
            {DAYS.map((day,i)=>{const date=new Date(week);date.setDate(date.getDate()+i);return <div key={day} className="border-l border-[#e7ece6] p-3 text-center"><p className="text-xs font-semibold text-[#477763]">{day}</p><p className="mt-1 text-xs text-[#879187]">{date.toLocaleDateString("pt-BR",{day:"2-digit",month:"2-digit"})}</p></div>;})}
          </div>
          {hours.map(({hour,minute})=><div key={hour+":"+minute} className="grid grid-cols-[76px_repeat(7,minmax(0,1fr))] border-b border-[#edf0eb] last:border-0">
            <div className="flex items-center justify-end pr-3 text-xs tabular-nums text-[#879187]">{pad(hour)}:{pad(minute)}</div>
            {DAYS.map((day,i)=>{const date=new Date(week);date.setDate(date.getDate()+i);date.setHours(hour,minute,0,0);const slot=slotMap.get(date.getTime());const past=date.getTime()<=Date.now();return <button key={day} disabled={pending||past||slot?.status==="booked"} onClick={()=>toggle(i,hour,minute,slot)} title={slot?.status==="booked"?"Horário reservado":slot?"Clique para retirar disponibilidade":"Clique para disponibilizar"} className={"m-1 min-h-8 rounded-md border text-[11px] transition "+(slot?.status==="booked"?"cursor-not-allowed border-amber-200 bg-amber-50 text-amber-700":slot?"border-[#b8d7c2] bg-[#dcefe3] text-[#205b49] hover:bg-[#c8e4d1]":past?"cursor-not-allowed border-transparent bg-[#f8f9f7] text-transparent":"border-[#edf0eb] bg-white text-transparent hover:border-[#b8d7c2] hover:bg-[#f0f7f1]")}>{slot?.status==="booked"?"Reservado":slot?"Livre":"+"}</button>;})}
          </div>)}
        </div>
      </div>}
    <p className="mt-3 text-xs text-[#879187]">Cada quadrado representa uma sessão de 30 minutos. Clique para liberar; clique novamente para retirar uma disponibilidade ainda não reservada.</p>
  </div>;
}
