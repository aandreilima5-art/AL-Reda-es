"use client";
import {useState} from "react";

type Criterion={id:string;title:string;description?:string|null;max_score:number|string;sort_order:number};
export type MonitoringRubric={id:string;title:string;max_score:number|string;instructions?:string|null;rubric_criteria:Criterion[]};
type SavedCriterion={criterion_id:string;score:number|string|null;feedback?:string|null};
type Feedback={corrected_pdf_path?:string|null;rubric_id?:string|null;rubric_snapshot?:{id:string;title:string;max_score:number|string;instructions?:string|null;criteria:Criterion[]};criterion_scores?:SavedCriterion[];title?:string;score?:number|string|null;score_max?:number|string|null;feedback?:string;improvements?:string;next_steps?:string;published?:boolean};
const field="mt-1 w-full rounded-xl border border-[var(--rsa-line)] bg-[var(--rsa-bg)] p-3 text-sm";
const number=(n:number|string)=>Number(n).toLocaleString("pt-BR",{maximumFractionDigits:2});

export default function MonitoringFeedbackFields({models,initial,modelsError,previousPrivateScore,defaultTopic,preferredRubricId,correctedPdfUrl}:{models:MonitoringRubric[];initial?:Feedback|null;modelsError?:boolean;previousPrivateScore?:string|null;defaultTopic?:string|null;preferredRubricId?:string|null;correctedPdfUrl?:string|null}){
 const historical=initial?.rubric_id&&Array.isArray(initial?.rubric_snapshot?.criteria)?{
  id:initial.rubric_id,title:initial.rubric_snapshot.title,max_score:initial.rubric_snapshot.max_score,
  instructions:initial.rubric_snapshot.instructions,rubric_criteria:initial.rubric_snapshot.criteria
 }:null;
 const choices=historical?[historical,...models.filter(m=>m.id!==historical.id)]:models;
 const [selected,setSelected]=useState(initial?initial.rubric_id||"":choices.some(m=>m.id===preferredRubricId)?preferredRubricId!:"");
 const [published,setPublished]=useState(initial?.published??true);
 const [scores,setScores]=useState<Record<string,string>>(()=>Object.fromEntries((initial?.criterion_scores||[]).map(c=>[c.criterion_id,c.score!=null?String(c.score):""])));
 const [comments,setComments]=useState<Record<string,string>>(()=>Object.fromEntries((initial?.criterion_scores||[]).map(c=>[c.criterion_id,c.feedback||""])));
 const model=choices.find(m=>m.id===selected);
 const criteria=(model?.rubric_criteria||[]).slice().sort((a,b)=>a.sort_order-b.sort_order);
 const filled=criteria.length>0&&criteria.every(c=>scores[c.id]!==undefined&&scores[c.id]!==""&&Number.isFinite(Number(scores[c.id]))&&Number(scores[c.id])>=0&&Number(scores[c.id])<=Number(c.max_score));
 const total=criteria.reduce((sum,c)=>sum+Math.round(Number(scores[c.id]||0)*100),0)/100;
 return <fieldset className="min-w-0 space-y-4">
  <legend className="sr-only">Devolutiva para o aluno</legend>
  
  {previousPrivateScore&&!initial&&<p className="rounded-lg bg-[var(--rsa-accent-soft)] p-3 text-xs">Existe uma nota anterior interna ({previousPrivateScore}). Ela não será publicada automaticamente.</p>}
  <div className="grid gap-3 md:grid-cols-2"><label className="block text-sm font-medium">Tema ou título da redação (opcional)<input name="essay_title" maxLength={300} defaultValue={initial?.title||defaultTopic||""} className={field}/></label>
  <label className="block text-sm font-medium">Tipo de correção<select name="rubric_id" value={selected} onChange={e=>setSelected(e.target.value)} className={field}>
   <option value="">Nota geral (sem competências)</option>
   {choices.map(m=><option key={m.id} value={m.id}>{m.title} · até {number(m.max_score)} pontos{historical?.id===m.id?" (modelo do registro)":""}</option>)}
  </select></label></div>
  {modelsError?<p role="alert" className="text-sm text-red-600">Não foi possível consultar os modelos ativos. Recarregue antes de alterar o tipo de correção.</p>:!choices.length&&<p className="text-xs text-[var(--rsa-muted)]">Nenhum modelo ativo. A administração pode cadastrá-los em Modelos de correção.</p>}
  {model?<div className="space-y-3">
   {model.instructions&&<p className="rounded-lg bg-[var(--rsa-accent-soft)] p-3 text-sm whitespace-pre-wrap">{model.instructions}</p>}
   <div className="rounded-xl bg-[var(--rsa-accent-soft)] p-4 flex flex-wrap items-center justify-between gap-2"><span className="text-sm font-semibold">Nota total calculada</span><strong className="text-2xl tabular-nums" aria-live="polite">{filled?number(total):"—"} <span className="text-sm font-medium">/ {number(model.max_score)}</span></strong>{!filled&&<span className="w-full text-xs text-[var(--rsa-muted)]">Preencha todas as competências para calcular a nota.</span>}</div>
   <div className="grid gap-3 xl:grid-cols-2">{criteria.map(c=><div key={c.id} className="min-w-0 space-y-2 rounded-xl border border-[var(--rsa-line)] p-3">
    <div className="flex flex-wrap items-start justify-between gap-2"><h3 className="font-semibold">{c.title}</h3><span className="text-xs text-[var(--rsa-muted)]">Até {number(c.max_score)} pontos</span></div>
    {c.description&&<p className="whitespace-pre-wrap text-xs text-[var(--rsa-muted)]">{c.description}</p>}
    <label className="block text-sm font-medium">Nota desta competência<input name={"criterion_score_"+c.id} type="number" min="0" max={c.max_score} step="0.01" required={published} value={scores[c.id]??""} onChange={e=>setScores(prev=>({...prev,[c.id]:e.target.value}))} className={field}/></label>
    <label className="block text-sm font-medium">Devolutiva desta competência<textarea name={"criterion_feedback_"+c.id} maxLength={5000} rows={2} required={published} value={comments[c.id]??""} onChange={e=>setComments(prev=>({...prev,[c.id]:e.target.value}))} className={field}/></label>
   </div>)}</div>
   <p className="text-xs text-[var(--rsa-muted)]">Para disponibilizar a correção por competências, preencha todas as notas e devolutivas. É possível salvar incompleto como rascunho.</p>
  </div>:<div className="grid gap-3 sm:grid-cols-2">
   <label className="block text-sm font-medium">Nota da redação (opcional)<input name="score" type="number" min="0" max="1000000" step="any" defaultValue={initial?.rubric_id?"":initial?.score??""} placeholder="Ex.: 880" className={field}/></label>
   <label className="block text-sm font-medium">Nota máxima<input name="score_max" type="number" min="0.01" max="1000000" step="any" defaultValue={initial?.rubric_id?1000:initial?.score_max??1000} className={field}/></label>
  </div>}
  {([["student_feedback","Parecer geral","feedback"],["student_improvements","Pontos de melhoria","improvements"],["student_next_steps","Orientações para o aluno","next_steps"]] as const).map(([name,label,key])=><label key={name} className="block text-sm font-medium">{label}<textarea name={name} rows={3} maxLength={5000} defaultValue={initial?.[key]??""} className={field}/></label>)}
  <div className="space-y-2 rounded-xl border border-[var(--rsa-line)] p-4">
   <label className="block text-sm font-medium">{initial?.corrected_pdf_path?"Substituir PDF corrigido (opcional)":"Anexar PDF da redação corrigida (opcional)"}<input name="corrected_pdf" type="file" accept="application/pdf,.pdf" className={field}/></label>
   <p className="text-xs text-[var(--rsa-muted)]">Até 4 MB. O arquivo faz parte da devolutiva ao aluno, não substitui o PDF original do agendamento.</p>
   {initial?.corrected_pdf_path&&<div className="flex flex-wrap items-center gap-3">{correctedPdfUrl?<a href={correctedPdfUrl} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold underline">Abrir PDF corrigido atual</a>:<span className="text-sm">PDF corrigido anexado.</span>}<label className="flex items-center gap-2 text-sm"><input type="checkbox" name="remove_corrected_pdf"/>Remover arquivo atual</label></div>}
  </div>
  <label className="flex items-start gap-2 rounded-lg bg-emerald-600/10 p-3 text-sm font-medium"><input type="checkbox" name="publish_feedback" checked={published} onChange={e=>setPublished(e.target.checked)} className="mt-1"/>Disponibilizar esta devolutiva ao aluno ao salvar. Desmarque para manter como rascunho.</label>
 </fieldset>;
}
