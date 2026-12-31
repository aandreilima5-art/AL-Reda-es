"use client";
import MediaComposer,{type MediaInput} from "@/components/monitoria/media-composer";
import {useState} from "react";
import EvolutionPanel from "./evolution-panel";
import {groupsFromAnswers,type Attempt} from "@/lib/simulado-evolution";
import type {SimuladoQuestion} from "./types";
import ExternalSheetImport from "./external-sheet-import";
import {useRouter} from "next/navigation";
import {finishMonitorSheet,returnMonitorSheet} from "@/app/student/acompanhamento/conferir/sheet-actions";
type Position={number:number;annulled:boolean};
export default function MonitorSheetReview({id,positions,alternatives,canCorrect,questions,history,historyError,examTitle,examId}:{id:string;positions:Position[];alternatives:string;canCorrect:boolean;questions:SimuladoQuestion[];history:Attempt[];historyError:boolean;examTitle:string;examId:string}){
 const router=useRouter();const [answers,setAnswers]=useState<string[]>(positions.map(p=>p.annulled?"-":"?"));
 const [feedback,setFeedback]=useState(""),[busy,setBusy]=useState(false),[confirmed,setConfirmed]=useState(false),[message,setMessage]=useState("");
 const [media,setMedia]=useState<MediaInput[]>([]),[uploading,setUploading]=useState(false);
 const hasFeedback=!!feedback.trim()||media.length>0;
 const ready=canCorrect&&answers.length>0&&!answers.includes("?")&&confirmed;
 async function save(returned=false){
  if(busy||uploading||!hasFeedback||(!returned&&!ready))return;
  setBusy(true);setMessage("");
  try{const r=returned?await returnMonitorSheet(id,feedback,media):await finishMonitorSheet(id,answers,feedback,media);if("error" in r)setMessage(r.error);else{setMessage(returned?"Cartão devolvido.":"Resultado salvo e disponibilizado ao aluno.");router.refresh();}}
  catch{setMessage("Não foi possível concluir. Atualize a página.");}finally{setBusy(false);}
 }
 return <section className="space-y-4 rounded-xl border border-[var(--rsa-line)] bg-[var(--rsa-surface)] p-4">
 {canCorrect&&<><div className="flex flex-wrap justify-between gap-2"><h2 className="font-semibold">Lançar respostas do cartão</h2><span className="text-sm text-[var(--rsa-muted)]">{answers.filter(a=>a!=="?").length}/{answers.length} conferidas</span></div>
 <ExternalSheetImport positions={positions} alternatives={alternatives} disabled={busy} onImport={values=>{setAnswers(values);setConfirmed(false);setMessage("");}}/>
 <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{positions.map((p,i)=><div key={i} className="flex items-center gap-1 rounded-lg border border-[var(--rsa-line)] p-2"><strong className="min-w-8 text-xs">{p.number}</strong>{p.annulled?<span className="text-xs text-[var(--rsa-muted)]">Anulada</span>:<>{answers[i]==="?"&&<span className="text-xs font-semibold text-amber-600" title="Pendente de revisão">?</span>}{[...alternatives,"-"].map(a=><button type="button" key={a} disabled={busy} aria-label={"Questão "+p.number+": "+(a==="-"?"Em branco":a)} aria-pressed={answers[i]===a} className={"min-w-8 rounded-full border px-2 py-1 text-xs "+(answers[i]===a?"rsa-action font-bold":"border-[var(--rsa-line)]")} onClick={()=>{setAnswers(old=>old.map((v,j)=>j===i?a:v));setConfirmed(false);}}>{a==="-"?"–":a}</button>)}</>}</div>)}</div>
 <p className="text-xs text-[var(--rsa-muted)]">– = em branco. As anuladas são desconsideradas dos acertos e erros.</p>
 <label className="flex gap-2 items-center text-sm"><input type="checkbox" disabled={busy||answers.includes("?")} checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>Revisei todas as marcações do aluno.</label><EvolutionPanel groups={groupsFromAnswers(questions,answers)} history={history} error={historyError} examTitle={examTitle} examId={examId} complete={answers.length>0&&!answers.includes("?")}/></>}
 <label className="block text-sm font-medium">Devolutiva personalizada para o aluno<textarea disabled={busy} value={feedback} onChange={e=>setFeedback(e.target.value)} maxLength={2000} rows={3} className="mt-1 block w-full rounded-xl border border-[var(--rsa-line)] bg-[var(--rsa-bg)] p-3" placeholder="Sugira os conteúdos prioritários com base na comparação, ou informe o motivo do reenvio."/></label>
 <MediaComposer onChange={setMedia} onBusy={setUploading} disabled={busy}/><p className="text-xs text-[var(--rsa-muted)]">Inclua uma orientação em texto ou áudio para que o aluno receba uma devolutiva personalizada.</p>
 <div className="flex flex-wrap gap-2"><button type="button" disabled={busy||uploading||!ready||!hasFeedback} onClick={()=>void save()} className="rsa-action rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-50">Conferir e enviar resultado ao aluno</button><button type="button" disabled={busy||uploading||!hasFeedback} onClick={()=>void save(true)} className="rounded-xl border border-[var(--rsa-line)] px-4 py-2.5 text-sm font-semibold disabled:opacity-50">Devolver para reenvio</button></div>
 {message&&<p role="status" className="text-sm">{message}</p>}
 </section>;
}
