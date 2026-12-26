"use client";
import {useState} from "react";
import {MONITORIA_AREAS} from "@/lib/monitoria/areas";

type Subject={id:string;name:string;monitoring_area:string|null};
export default function SubjectAssignment({subjects,initial}:{subjects:Subject[];initial:string[]}){
 const [selected,setSelected]=useState(initial);
 const groups=[...MONITORIA_AREAS.map(a=>({id:a.id,label:a.label,subjects:subjects.filter(d=>d.monitoring_area===a.id)})),{id:"other",label:"Sem área definida",subjects:subjects.filter(d=>!MONITORIA_AREAS.some(a=>a.id===d.monitoring_area))}];
 return <div className="mt-3 space-y-3">
  <p className="text-xs text-slate-400">A inteligência pedagógica e os alertas do monitor ficam restritos às disciplinas selecionadas abaixo.</p>
  <div className="grid gap-3 sm:grid-cols-2">{groups.filter(g=>g.subjects.length).map(g=>{
   const all=g.subjects.every(d=>selected.includes(d.id));
   return <fieldset key={g.id} className="rounded-xl border border-white/10 p-3"><legend className="px-1 text-sm font-bold">{g.label}</legend><button type="button" onClick={()=>setSelected(prev=>all?prev.filter(id=>!g.subjects.some(d=>d.id===id)):[...new Set([...prev,...g.subjects.map(d=>d.id)])])} className="mb-2 text-xs font-semibold text-[#69f0c4]">{all?"Desmarcar área":"Selecionar toda a área"}</button><div className="grid gap-2">{g.subjects.map(d=><label key={d.id} className="flex items-center gap-2 text-sm"><input type="checkbox" name="subject_ids" value={d.id} checked={selected.includes(d.id)} onChange={e=>setSelected(prev=>e.target.checked?[...prev,d.id]:prev.filter(id=>id!==d.id))}/>{d.name}</label>)}</div></fieldset>;
  })}</div>
 </div>;
}
