"use client";

import { useState, useTransition } from "react";
import { saveWeeklyAvailabilityBatch } from "../actions";

type Entry = { id?: string; weekday: number; starts_at: string; ends_at: string; slot_minutes: number; active: boolean };
const DAYS=["Domingo","Segunda-feira","Terça-feira","Quarta-feira","Quinta-feira","Sexta-feira","Sábado"];
const blank=():Entry=>({weekday:1,starts_at:"08:00",ends_at:"12:00",slot_minutes:30,active:true});

export default function MentorAvailabilityManager({initial}:{initial:Entry[]}) {
 const [entries,setEntries]=useState<Entry[]>(initial.map(x=>({...x,starts_at:String(x.starts_at).slice(0,5),ends_at:String(x.ends_at).slice(0,5),active:x.active!==false})));
 const [message,setMessage]=useState("");
 const [pending,startTransition]=useTransition();
 const update=(i:number,patch:Partial<Entry>)=>setEntries(prev=>prev.map((x,n)=>n===i?{...x,...patch}:x));
 const save=()=>startTransition(async()=>{
  try {
   const result=await saveWeeklyAvailabilityBatch(JSON.stringify(entries));
   const savedEntries=Array.isArray(result.availability)?result.availability as Entry[]:[];
   setEntries(savedEntries.map(x=>({...x,starts_at:String(x.starts_at).slice(0,5),ends_at:String(x.ends_at).slice(0,5),active:x.active!==false})));
   setMessage("Toda a disponibilidade foi salva de uma vez.");
  } catch(e) {
   setMessage(e instanceof Error?e.message:"Não foi possível salvar a disponibilidade.");
  }
 });
 return <section className="mt-8 rounded-2xl border border-white/10 bg-white/5 p-6">
  <div className="flex flex-wrap items-start justify-between gap-3">
   <div><h2 className="text-xl font-semibold">Minha disponibilidade recorrente</h2><p className="mt-1 text-sm opacity-70">Adicione e ajuste quantas faixas quiser. Nada é salvo até clicar no botão ao final.</p></div>
   <button type="button" disabled={pending} onClick={()=>{setEntries(p=>[...p,blank()]);setMessage("");}} className="rounded-lg border border-white/20 px-4 py-2 text-sm disabled:opacity-50">+ Adicionar faixa</button>
  </div>
  {!entries.length?<p className="mt-4 rounded-xl border border-dashed border-white/20 p-6 text-sm opacity-70">Nenhuma faixa cadastrada. Adicione os horários que deseja liberar.</p>:<div className="mt-4 space-y-3">
   {entries.map((entry,i)=><div key={entry.id||"new-"+i} className="grid gap-3 rounded-xl border border-white/10 bg-black/10 p-4 sm:grid-cols-2 lg:grid-cols-[1.2fr_1fr_1fr_1fr_auto_auto]">
    <label className="text-xs">Dia<select disabled={pending} value={entry.weekday} onChange={e=>update(i,{weekday:Number(e.target.value)})} className="mt-1 w-full rounded-lg border bg-transparent p-2.5 text-sm">{DAYS.map((d,n)=><option key={d} value={n} className="text-slate-900">{d}</option>)}</select></label>
    <label className="text-xs">Início<input disabled={pending} type="time" value={entry.starts_at} onChange={e=>update(i,{starts_at:e.target.value})} className="mt-1 w-full rounded-lg border bg-transparent p-2.5 text-sm"/></label>
    <label className="text-xs">Fim<input disabled={pending} type="time" value={entry.ends_at} onChange={e=>update(i,{ends_at:e.target.value})} className="mt-1 w-full rounded-lg border bg-transparent p-2.5 text-sm"/></label>
    <label className="text-xs">Duração<select disabled={pending} value={entry.slot_minutes} onChange={e=>update(i,{slot_minutes:Number(e.target.value)})} className="mt-1 w-full rounded-lg border bg-transparent p-2.5 text-sm">{[30,45,60,90,120].map(n=><option key={n} value={n} className="text-slate-900">{n} minutos</option>)}</select></label>
    <button type="button" disabled={pending} onClick={()=>update(i,{active:!entry.active})} className={"self-end rounded-lg border px-3 py-2.5 text-xs disabled:opacity-50 "+(entry.active?"border-emerald-300/30 text-emerald-200":"border-amber-300/30 text-amber-200")}>{entry.active?"Ativa":"Pausada"}</button>
    <button type="button" disabled={pending} onClick={()=>setEntries(p=>p.filter((_,n)=>n!==i))} className="self-end rounded-lg border border-red-300/30 px-3 py-2.5 text-xs text-red-300 disabled:opacity-50">Remover</button>
   </div>)}
  </div>}
  {message?<p role="status" className="mt-4 rounded-lg bg-violet-400/10 p-3 text-sm text-violet-200">{message}</p>:null}
  <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
   <p className="text-xs opacity-65">{entries.length} faixa(s) na programação. As alterações ainda não foram publicadas.</p>
   <button type="button" disabled={pending} onClick={save} className="rounded-lg bg-[#20d6a0] px-5 py-3 text-sm font-bold text-[#06283a] disabled:opacity-50">{pending?"Salvando tudo...":"Salvar toda a disponibilidade"}</button>
  </div>
 </section>;
}
