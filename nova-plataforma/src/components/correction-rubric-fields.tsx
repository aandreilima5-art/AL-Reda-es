"use client";
import {useMemo,useState} from "react";
type Criterion={id:string;title:string;description:string|null;max_score:number;sort_order:number};
type Rubric={id:string;title:string;max_score:number;instructions:string|null;rubric_criteria:Criterion[]};
export default function CorrectionRubricFields({models,initialRubricId,initialScores}:{models:Rubric[];initialRubricId:string|null;initialScores:Record<string,number|null>}){
 const [selected,setSelected]=useState(initialRubricId||models[0]?.id||"");
 const rubric=useMemo(()=>models.find(m=>m.id===selected),[models,selected]);
 return <div className="space-y-3 rounded-xl border border-[#e1e7df] bg-[#f7f8f5] p-4">
  <label className="block text-sm font-semibold text-[#174638]">Tipo de correção<select name="rubric_id" required value={selected} onChange={e=>setSelected(e.target.value)} className="mt-2 w-full rounded-xl border border-[#dce4dc] bg-white px-3 py-3 text-sm"><option value="">Selecione o modelo</option>{models.map(m=><option key={m.id} value={m.id}>{m.title} · até {Number(m.max_score).toLocaleString("pt-BR")} pontos</option>)}</select></label>
  {rubric?<><div className="flex items-center justify-between text-xs text-[#607568]"><span>{rubric.title}</span><strong>Nota máxima: {Number(rubric.max_score).toLocaleString("pt-BR")}</strong></div>{rubric.instructions?<p className="rounded-lg bg-white p-3 text-xs leading-5 text-[#607568]">{rubric.instructions}</p>:null}
  <div className="grid gap-3 sm:grid-cols-2">{rubric.rubric_criteria.slice().sort((a,b)=>a.sort_order-b.sort_order).map(c=><label key={c.id} className="block text-xs font-semibold text-[#34483d]">{c.title} <span className="font-normal text-[#718278]">(máx. {Number(c.max_score)})</span><input name={"criterion_"+c.id} type="number" min="0" max={c.max_score} step="0.01" defaultValue={initialScores[c.id]??""} placeholder={"0–"+c.max_score} className="mt-1 w-full rounded-lg border border-[#dce4dc] bg-white px-3 py-2 text-sm"/>{c.description?<span className="mt-1 block font-normal text-[#718278]">{c.description}</span>:null}</label>)}</div><p className="text-xs text-[#718278]">A soma dos critérios será usada como nota final quando todos forem preenchidos.</p></>:<p className="text-xs text-amber-700">Cadastre e ative ao menos um modelo em Administração → Modelos de correção.</p>}
 </div>;
}
