"use client";
import {useState} from "react";
import type {DiagnosticGroup} from "./types";
import {normalize} from "@/lib/simulado-evolution";
export function examArea(discipline:string){
 const d=normalize(discipline);
 if(/matematica|raciocinio logico/.test(d))return "Matemática";
 if(/educacao fisica|historia da arte/.test(d))return "Linguagens";
 if(/historia|geografia|filosofia|sociologia|humanas/.test(d))return "Ciências humanas";
 if(/quimica|fisica|biologia|natureza|ciencias naturais/.test(d))return "Ciências da natureza";
 if(/portugues|linguagem|linguagens|literatura|ingles|espanhol|arte|educacao fisica|gramatica|interpretacao/.test(d))return "Linguagens";
 return discipline.trim()||"Área não classificada";
}
export default function AreaPerformance({groups}:{groups:DiagnosticGroup[]}){
 const [selected,setSelected]=useState<string|null>(null);
 const areas=new Map<string,DiagnosticGroup[]>();for(const g of groups||[]){const a=examArea(g.discipline);areas.set(a,[...(areas.get(a)||[]),g]);}
 const rows=selected?areas.get(selected)||[]:[];
 const totals=(rows:DiagnosticGroup[])=>rows.reduce((s,g)=>({valid:s.valid+g.total-g.annulled,correct:s.correct+g.correct,wrong:s.wrong+g.wrong,blank:s.blank+g.blank}),{valid:0,correct:0,wrong:0,blank:0});
 const priorities=rows.filter(g=>g.wrong+g.blank>0).sort((a,b)=>b.wrong+b.blank-a.wrong-a.blank);
 const strengths=rows.filter(g=>g.correct>0).sort((a,b)=>b.correct/Math.max(1,b.total-b.annulled)-a.correct/Math.max(1,a.total-a.annulled)||b.correct-a.correct);
 function list(items:DiagnosticGroup[]){return <div className="divide-y divide-[var(--rsa-line)]">{items.map((g,i)=><div className="py-2" key={i}><p className="text-xs opacity-70">{g.discipline}</p><p className="text-sm font-semibold">{g.topic||"Sem assunto"}{g.subtopic?" · "+g.subtopic:""}</p><p className="text-xs">{g.correct}/{g.total-g.annulled} acertos · {g.wrong} erros · {g.blank} em branco</p></div>)}</div>}
 if(!areas.size)return null;
 return <section className="space-y-3"><h4 className="text-sm font-semibold">Desempenho por área</h4><div className="grid grid-cols-2 gap-2 lg:grid-cols-4">{[...areas].map(([area,items])=>{const t=totals(items),rate=t.valid?Math.round(t.correct*100/t.valid):0;return <button type="button" key={area} aria-pressed={selected===area} onClick={()=>setSelected(selected===area?null:area)} className={"rounded-xl border p-3 text-left transition "+(selected===area?"border-emerald-500 ring-1 ring-emerald-500":"border-[var(--rsa-line)]")}><p className="text-xs font-semibold">{area}</p><strong className="mt-1 block text-xl">{t.valid?rate+"%":"—"}</strong><div className="mt-2 flex h-1.5 overflow-hidden rounded-full bg-gray-200">{t.valid>0&&<><div className="bg-emerald-500" style={{width:t.correct*100/t.valid+"%"}}/><div className="bg-red-500" style={{width:t.wrong*100/t.valid+"%"}}/><div className="bg-amber-400" style={{width:t.blank*100/t.valid+"%"}}/></>}</div><p className="mt-2 text-xs opacity-75">{t.correct}/{t.valid} acertos</p></button>})}</div>
 {selected&&<div className="rounded-xl border border-[var(--rsa-line)] p-3 space-y-3"><h5 className="font-bold">{selected}</h5><div className="grid gap-3 md:grid-cols-2"><div className="rounded-lg bg-red-500/10 p-3"><p className="text-sm font-bold text-red-600">Prioridades de revisão</p>{priorities.length?list(priorities.slice(0,3)):<p className="mt-2 text-xs">Nenhum erro ou branco nesta área.</p>}</div><div className="rounded-lg bg-emerald-500/10 p-3"><p className="text-sm font-bold text-emerald-600">Assuntos com acertos</p>{strengths.length?list(strengths.slice(0,3)):<p className="mt-2 text-xs">Ainda sem acertos nesta área.</p>}</div></div><details><summary className="cursor-pointer text-xs font-semibold">Ver todos os conteúdos da área ({rows.length})</summary>{list(rows)}</details></div>}
 </section>;
}
