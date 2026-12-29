"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveExamMapping } from "./actions";
import type { SimuladoExam, SimuladoQuestion } from "@/components/simulado/types";

const field="w-full min-w-[120px] rounded-lg border border-[#dce4dc] bg-white px-2 py-2 text-sm";
export default function ExamEditor({exam}:{exam:SimuladoExam}) {
  const router=useRouter();
  const [rows,setRows]=useState<SimuladoQuestion[]>(()=>Array.from({length:exam.question_count},(_,i)=>exam.questions?.find(q=>q.number===i+1)||{number:i+1,discipline:"",topic:"",subtopic:"",answer:""}));
  const [raw,setRaw]=useState("");
  const [showAI,setShowAI]=useState(false);
  const [message,setMessage]=useState("");
  const [pending,startTransition]=useTransition();
  const prompt=`Classifique a prova "${exam.title}" com ${exam.question_count} questões, usando o PDF e o gabarito oficial que anexarei. Não invente gabaritos. Use as alternativas ${exam.alternatives.split("").join(", ")}; se oficialmente anulada, use X; se não houver gabarito verificável, deixe answer vazio. Identifique a disciplina, o assunto e, quando necessário, o subassunto (em português). Padronize nomes de conteúdos iguais. Retorne exclusivamente um array JSON válido, sem Markdown, com exatamente ${exam.question_count} objetos em ordem numérica: [{"number":1,"discipline":"Matemática","topic":"Funções","subtopic":"Função afim","answer":"A"}]. O número começa em 1. Não inclua dados pessoais de alunos. Se não souber classificar algo, deixe o campo vazio para revisão humana.`;
  function update(i:number,key:keyof Omit<SimuladoQuestion,"number">,value:string) {
    setRows(old=>old.map((row,index)=>index===i?{...row,[key]:value}:row));
  }
  function importJson(value:string) {
    try {
      const parsed:unknown=JSON.parse(value.trim().replace(/^\x60\x60\x60(?:json)?\s*/i,"").replace(/\s*\x60\x60\x60$/,""));
      if(!Array.isArray(parsed)||parsed.length!==exam.question_count) throw new Error("O JSON deve conter exatamente "+exam.question_count+" questões.");
      const seen=new Set<number>();
      const imported=parsed.map((item:Record<string,unknown>)=>{
        if(!item||typeof item!=="object"||!Number.isInteger(item.number)||Number(item.number)<1||Number(item.number)>exam.question_count||seen.has(Number(item.number))) throw new Error("Numeração inválida ou duplicada.");
        seen.add(Number(item.number));
        for(const key of ["discipline","topic","subtopic","answer"]) if(typeof item[key]!=="string") throw new Error("Campos inválidos. Utilize o formato do prompt.");
        const answer=String(item.answer).trim().toUpperCase();
        if(answer&&!([...exam.alternatives,"X"].includes(answer))) throw new Error("Gabarito inválido na questão "+item.number);
        return {number:Number(item.number),discipline:String(item.discipline).trim(),topic:String(item.topic).trim(),subtopic:String(item.subtopic).trim(),answer};
      }).sort((a,b)=>a.number-b.number);
      setRows(imported);setMessage("Importação preenchida na tabela. Confira o gabarito oficial e os assuntos antes de publicar.");
    } catch(e) {setMessage(e instanceof Error?e.message:"JSON inválido.");}
  }
  function save(publish:boolean) {
    if(publish&&rows.some(r=>!r.discipline.trim()||!r.topic.trim()||!r.answer)) {setMessage("Preencha disciplina, assunto e gabarito de todas as questões antes de publicar.");return;}
    if(publish&&!window.confirm("Publicar esta versão? Ela será reutilizada para corrigir os cartões-resposta e não poderá ser editada."))return;
    startTransition(async()=>{
      try {const result=await saveExamMapping(exam.id,rows,publish);setMessage(result.error|| (publish?"Prova publicada.":"Rascunho salvo."));if(!result.error)router.refresh();}
      catch(e){setMessage(e instanceof Error?e.message:"Erro ao salvar.");}
    });
  }
  const ready=rows.filter(r=>r.discipline.trim()&&r.topic.trim()&&r.answer).length;
  return <section className="mt-6 rounded-2xl border border-[#e1e7df] bg-white p-4 sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-semibold text-[#174638]">{exam.title}</h2><p className="mt-1 text-sm text-[#68756d]">{ready}/{exam.question_count} questões completas · {exam.published?"Publicada":"Rascunho"}</p></div>{!exam.published?<button type="button" onClick={()=>setShowAI(true)} className="rounded-xl bg-[#fff3e8] px-4 py-3 text-sm font-semibold text-[#9b4829]">Assistente Claude</button>:null}</div>
    {showAI&&!exam.published?<div role="dialog" aria-label="Assistente Claude" className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"><div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-xl">
      <div className="flex justify-between gap-3"><h3 className="text-lg font-semibold">Classificar prova com Claude</h3><button type="button" onClick={()=>setShowAI(false)} aria-label="Fechar" className="rounded-lg border px-3 py-1">Fechar</button></div>
      <p className="mt-2 text-sm text-[#68756d]">Abra o Claude em uma janela separada usando sua própria conta. Anexe somente a prova e o gabarito oficial, copie o prompt e cole a resposta JSON abaixo. Não envie cartões-resposta nem dados pessoais de alunos.</p>
      <textarea readOnly value={prompt} rows={6} className="mt-3 w-full rounded-xl border p-3 text-sm"/>
      <div className="mt-2 flex flex-wrap gap-2"><button type="button" onClick={async()=>{try{await navigator.clipboard.writeText(prompt);setMessage("Prompt copiado.");}catch{setMessage("Selecione e copie o texto do prompt manualmente.");}}} className="rounded-lg border px-4 py-2 text-sm font-semibold">Copiar prompt</button>
      <button type="button" onClick={()=>window.open("https://claude.ai/new","_blank","popup,width=950,height=800,noopener,noreferrer")} className="rounded-lg bg-[#9b4829] px-4 py-2 text-sm font-semibold text-white">Abrir Claude ↗</button></div>
      <label className="mt-4 block text-sm font-semibold">Resposta JSON do Claude<textarea value={raw} onChange={e=>setRaw(e.target.value)} rows={7} placeholder='[{"number":1,"discipline":"Matemática",...}]' className="mt-2 w-full rounded-lg border p-3 font-mono text-xs"/></label>
      <label className="mt-2 block text-xs text-[#68756d]">Ou importar arquivo JSON<input type="file" accept=".json,application/json" className="mt-1 block" onChange={async e=>{const file=e.target.files?.[0];if(file){if(file.size>1024*1024){setMessage("Arquivo muito grande.");return;}setRaw(await file.text());}}}/></label>
      <button type="button" onClick={()=>{importJson(raw);}} className="mt-3 rounded-xl bg-[#174638] px-4 py-3 text-sm font-semibold text-white">Preencher tabela</button>
      <p role="status" className="mt-2 text-sm">{message}</p>
      <p className="mt-2 text-xs text-[#68756d]">A importação não publica a prova. Feche esta janela e revise a tabela.</p>
    </div></div>:null}
    <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[700px] text-left">
      <thead className="text-xs uppercase text-[#68756d]"><tr>{["Nº","Disciplina","Assunto","Subassunto (opcional)","Gabarito"].map(h=><th key={h} className="px-2 py-3">{h}</th>)}</tr></thead><tbody>{rows.map((q,i)=><tr key={q.original_number??q.number} className="border-t border-[#e1e7df]"><td className="px-2 py-2 text-sm font-semibold">{q.original_number??q.number}</td>
        {(["discipline","topic","subtopic"] as const).map((key)=><td key={key} className="px-1 py-1"><input aria-label={key+" da questão "+(q.original_number??q.number)} className={field} disabled={exam.published||pending} value={q[key]} maxLength={key==="discipline"?100:180} onChange={e=>update(i,key,e.target.value)}/></td>)}
        <td className="px-1 py-1"><select aria-label={"Gabarito da questão "+(q.original_number??q.number)} className={field} disabled={exam.published||pending} value={q.answer} onChange={e=>update(i,"answer",e.target.value)}><option value="">—</option>{[...exam.alternatives,"X"].map(a=><option key={a} value={a}>{a==="X"?"Anulada":a}</option>)}</select></td>
      </tr>)}</tbody></table></div>
    {!exam.published?<div className="mt-4 flex flex-wrap items-center gap-3"><button disabled={pending} onClick={()=>save(false)} className="rounded-xl border border-[#cbd8cd] px-4 py-3 text-sm font-semibold">Salvar rascunho</button><button disabled={pending||ready!==exam.question_count} onClick={()=>save(true)} className="rounded-xl bg-[#174638] px-4 py-3 text-sm font-semibold text-white disabled:opacity-50">Conferi e quero publicar</button></div>:<p className="mt-4 text-sm text-[#68756d]">Os gabaritos publicados ficam bloqueados para preservar os diagnósticos. Cadastre outra versão se precisar alterar a prova.</p>}
    <p role="status" className="mt-3 text-sm">{message}</p>
  </section>;
}
