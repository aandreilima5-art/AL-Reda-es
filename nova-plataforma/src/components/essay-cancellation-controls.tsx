"use client";
import {useState,useTransition} from "react";
import {useRouter} from "next/navigation";
import {changeEssayCancellation} from "@/app/admin/redacoes/actions";

const outline="rounded-lg border border-[var(--rsa-line)] px-3 py-2 text-xs font-semibold text-[var(--rsa-text)] disabled:opacity-50";
const danger="rounded-lg bg-red-700 px-3 py-2 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-50";
const field="w-full rounded-lg border border-[var(--rsa-line)] bg-[var(--rsa-bg)] p-2 text-sm text-[var(--rsa-text)]";
const panel="rsa-work-panel space-y-3 rounded-xl border border-[var(--rsa-line)] bg-[var(--rsa-surface)] p-3 text-[var(--rsa-text)]";
function Status({message,error}:{message:string;error:boolean}){
  return message?<p role={error?"alert":"status"} className={`rounded-lg p-2 text-xs ${error?"bg-red-100 text-red-800":"bg-emerald-100 text-emerald-900"}`}>{message}</p>:null;
}
export function EssayCancellationControl({essayId,pending=false,returnToQueue=false}:{essayId:string;admin?:boolean;pending?:boolean;returnToQueue?:boolean}){
  const router=useRouter();const [reason,setReason]=useState("");const [message,setMessage]=useState("");const [error,setError]=useState(false);const [busy,start]=useTransition();const [done,setDone]=useState(false);
  return <details className="max-w-full text-sm">
    <summary className="cursor-pointer text-xs font-semibold text-red-600">{pending?"Concluir cancelamento":"Cancelar envio"}</summary>
    <div className={`mt-2 min-w-[220px] ${panel}`}>
      <label className="block text-xs font-medium">Justificativa obrigatória<textarea className={`mt-1 ${field}`} rows={2} maxLength={1000} value={reason} onChange={e=>setReason(e.target.value)} placeholder="Descreva o motivo do cancelamento"/></label>
      <div className="flex flex-wrap gap-1.5">{["Envio duplicado","Imagem ou arquivo incorreto","Imagem ilegível"].map(option=><button key={option} type="button" disabled={busy||done} className={outline} onClick={()=>setReason(option)}>{option}</button>)}</div>
      <p className="text-xs text-[var(--rsa-muted)]">O envio sairá da fila e o crédito debitado será devolvido ao aluno. O motivo e o responsável ficarão registrados no histórico.</p>
      <button type="button" className={danger} disabled={busy||done||reason.trim().length<5} onClick={()=>{
        if(!window.confirm("Cancelar este envio e devolver o crédito debitado?"))return;
        start(async()=>{try{const r=await changeEssayCancellation("cancel",essayId,reason.trim());setMessage(r.message);setError(!r.ok);if(r.ok){setDone(true);if(returnToQueue)router.push("/corrector");router.refresh();}}catch{setMessage("Não foi possível confirmar o cancelamento. Atualize e tente novamente.");setError(true);}});
      }}>{busy?"Processando…":"Confirmar cancelamento e estorno"}</button>
      <Status message={message} error={error}/>
    </div>
  </details>;
}
export function ResolveEssayCancellation({requestId}:{requestId:string}){
  const router=useRouter();const [reason,setReason]=useState("");const [message,setMessage]=useState("");const [error,setError]=useState(false);const [busy,start]=useTransition();const [done,setDone]=useState(false);
  function resolve(approve:boolean){
    if(approve&&!window.confirm("Aprovar o cancelamento e devolver o crédito ao aluno?"))return;
    start(async()=>{try{const r=await changeEssayCancellation(approve?"approve":"reject",requestId,reason.trim());setMessage(r.message);setError(!r.ok);if(r.ok){setDone(true);router.refresh();}}catch{setError(true);setMessage("Não foi possível confirmar a decisão. Atualize e tente novamente.");}});
  }
  return <div className="space-y-2"><label className="block text-xs font-medium">Observação (obrigatória para recusar)<textarea rows={2} className={`mt-1 ${field}`} value={reason} maxLength={1000} onChange={e=>setReason(e.target.value)}/></label><div className="flex flex-wrap gap-2"><button type="button" className={danger} disabled={busy||done} onClick={()=>resolve(true)}>Aprovar e estornar</button><button type="button" className={outline} disabled={busy||done||reason.trim().length<5} onClick={()=>resolve(false)}>Recusar</button></div><Status message={message} error={error}/></div>;
}
export type DuplicateEssay={id:string;title:string;status:string;submitted_at:string;preview:string|null;fileUrl?:string|null;pending:boolean;storage_path?:string|null};
export type DuplicateGroup={student_id:string;student_name:string;normalized_title:string;essays:DuplicateEssay[]};
const labels:Record<string,string>={submitted:"Na fila",assigned:"Atribuída",in_review:"Em correção",returned:"Devolvida"};
export function DuplicateEssayGroup({group}:{group:DuplicateGroup}){
  const router=useRouter();const [keep,setKeep]=useState("");const [targets,setTargets]=useState<string[]>([]);const [reason,setReason]=useState("Envios duplicados confirmados pela administração.");const [message,setMessage]=useState("");const [error,setError]=useState(false);const [busy,start]=useTransition();const [done,setDone]=useState(false);
  return <details className={panel}><summary className="cursor-pointer"><span className="font-semibold">{group.essays[0]?.title}</span><span className="ml-2 text-xs text-[var(--rsa-muted)]">{group.student_name} · {group.essays.length} envios</span></summary>
    <p className="text-xs text-[var(--rsa-muted)]">Confira o conteúdo: mesmo título não significa que as redações são iguais. Escolha uma para manter e marque apenas as cópias.</p>
    <div className="space-y-2">{group.essays.map(e=><div key={e.id} className="rounded-lg border border-[var(--rsa-line)] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-medium">{new Date(e.submitted_at).toLocaleString("pt-BR",{timeZone:"America/Recife"})} · {labels[e.status]||e.status}{e.pending?" · Cancelamento em análise":""}</p>{e.fileUrl?<a className="text-xs font-semibold text-[var(--rsa-link)] underline" href={e.fileUrl} target="_blank" rel="noreferrer">Abrir arquivo</a>:e.storage_path?<span className="text-xs text-[var(--rsa-muted)]">Arquivo indisponível</span>:null}</div>
      {e.preview&&<p className="mt-1 break-words text-xs text-[var(--rsa-muted)]">{e.preview}</p>}
      <div className="mt-2 flex flex-wrap gap-4 text-sm"><label className="flex items-center gap-2"><input type="radio" checked={keep===e.id} disabled={e.pending||busy||done} onChange={()=>{setKeep(e.id);setTargets(old=>old.filter(id=>id!==e.id));}}/>Manter</label><label className="flex items-center gap-2"><input type="checkbox" checked={targets.includes(e.id)} disabled={keep===e.id||e.status==="returned"||busy||done} onChange={ev=>setTargets(old=>ev.target.checked?[...old,e.id]:old.filter(id=>id!==e.id))}/>Cancelar e estornar</label></div>
    </div>)}</div>
    <label className="block text-xs font-medium">Motivo<textarea rows={2} className={`mt-1 ${field}`} maxLength={1000} value={reason} onChange={e=>setReason(e.target.value)}/></label>
    <button type="button" className={danger} disabled={!keep||targets.length===0||targets.length>30||reason.trim().length<5||busy||done} onClick={()=>{if(!window.confirm(`Manter o envio selecionado e cancelar ${targets.length} outro(s), com estorno dos créditos correspondentes?`))return;start(async()=>{try{const r=await changeEssayCancellation("duplicates",keep,reason.trim(),targets);setError(!r.ok);setMessage(r.message);if(r.ok){setDone(true);router.refresh();}}catch{setError(true);setMessage("Não foi possível confirmar. Atualize e tente novamente.");}});}}>{busy?"Processando…":`Cancelar ${targets.length} duplicado(s)`}</button>
    <Status message={message} error={error}/>
  </details>;
}
