"use client";

import {useRef,useState} from "react";
import Link from "next/link";
import {ArrowUpRight,MessageCircle,Send,X} from "lucide-react";
import QuestionForm from "./duvidas/question-form";

type Props={subjects:{id:string;name:string}[];pending:number|null;answered:number|null;subjectsError:boolean};
export default function DashboardQuestionCard({subjects,pending,answered,subjectsError}:Props){
 const dialog=useRef<HTMLDialogElement>(null);
 const [draft,setDraft]=useState("");
 const canAsk=subjects.length>0&&!subjectsError;
 return <section className="rsa-dashboard-surface rsa-dashboard-question min-w-0 rounded-2xl border p-4 sm:p-5" aria-labelledby="dashboard-questions-title">
  <div className="flex items-center justify-between gap-2">
   <div className="flex min-w-0 items-center gap-2"><span className="rsa-dashboard-icon flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"><MessageCircle size={19}/></span><h2 className="text-sm font-bold sm:text-base" id="dashboard-questions-title">Minhas dúvidas</h2></div>
   <Link href="/student/duvidas" title="Ver todas as minhas dúvidas" aria-label="Ver todas as minhas dúvidas" className="rsa-dashboard-link shrink-0 rounded-lg p-1.5"><ArrowUpRight size={18}/></Link>
  </div>
  <div className="mt-4 grid grid-cols-2 gap-2">
   <Link href="/student/duvidas?status=pending" className="rsa-dashboard-stat rounded-lg px-3 py-2"><span className="rsa-dashboard-number block text-xl font-bold tabular-nums">{pending??"—"}</span><span className="rsa-dashboard-muted text-xs">Pendentes</span></Link>
   <Link href="/student/duvidas?status=answered" className="rsa-dashboard-stat rounded-lg px-3 py-2"><span className="rsa-dashboard-number block text-xl font-bold tabular-nums">{answered??"—"}</span><span className="rsa-dashboard-muted text-xs">Respondidas</span></Link>
  </div>
  <label className="mt-3 block text-xs font-semibold" htmlFor="dashboard-question-draft">Nova dúvida</label>
  <textarea id="dashboard-question-draft" rows={2} value={draft} onChange={e=>setDraft(e.target.value)} maxLength={5000} placeholder="Digite sua dúvida..." disabled={!canAsk} className="mt-1.5 block w-full resize-none px-3 py-2 text-sm leading-5 disabled:opacity-60"/>
  {!canAsk&&<p className="mt-2 text-xs rsa-dashboard-muted">{subjectsError?"Não foi possível carregar as disciplinas.":"Nenhum monitor disponível no momento."}</p>}
  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
   <Link href="/student/duvidas" className="rsa-dashboard-link text-xs font-semibold">Ver minhas dúvidas</Link>
   <button type="button" disabled={!canAsk} onClick={()=>dialog.current?.showModal()} className="rsa-dashboard-primary inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold disabled:opacity-50"><Send size={13}/> Continuar</button>
  </div>
  <dialog ref={dialog} aria-labelledby="dashboard-question-dialog-title" className="rsa-dashboard-dialog m-auto max-h-[90dvh] w-[min(92vw,640px)] overflow-y-auto rounded-2xl border p-5 sm:p-6">
   <div className="flex items-center justify-between gap-3"><h2 id="dashboard-question-dialog-title" className="text-xl font-bold">Enviar dúvida</h2><button type="button" aria-label="Fechar formulário" className="rsa-dashboard-link rounded-lg p-2" onClick={()=>dialog.current?.close()}><X size={20}/></button></div>
   <QuestionForm subjects={subjects} questionValue={draft} onQuestionChange={setDraft}/>
  </dialog>
 </section>;
}
