"use client";
import {useState} from "react";
import ExamDownloads from "@/components/question-bank/exam-downloads";
import {conferAnswerSheet} from "@/app/student/acompanhamento/conferir/actions";
import {sendSheetToMonitor} from "@/app/student/acompanhamento/conferir/sheet-actions";
import {useRouter} from "next/navigation";
import AutoResultCard from "./auto-result";
import type {AutoExam,AutoResult} from "./auto-types";
const button="rsa-action rounded-xl px-4 py-2.5 text-sm font-semibold";
export default function AutoSheet({exams}:{exams:AutoExam[]}){
 const [id,setId]=useState(""),[answers,setAnswers]=useState<string[]>([]),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[result,setResult]=useState<AutoResult|null>(null),[checked,setChecked]=useState(false);
 const router=useRouter();
 const [uploadMessage,setUploadMessage]=useState("");
 const exam=exams.find(e=>e.id===id);
 function choose(value:string){const e=exams.find(e=>e.id===value);setId(value);setAnswers(Array(e?.question_count||0).fill("?"));setResult(null);setMessage("");setChecked(false);setUploadMessage("");}
 async function send(fd:FormData){if(!exam||busy)return;setBusy(true);setUploadMessage("");try{fd.set("exam_id",exam.id);const r=await sendSheetToMonitor(fd);if("error" in r)setUploadMessage(r.error);else{setUploadMessage("Cartão enviado! Acompanhe a situação dos seus envios abaixo.");router.refresh();}}catch{setUploadMessage("Não foi possível enviar o arquivo. Tente novamente.");}finally{setBusy(false);}}
 async function correct(){if(!exam||busy||!checked||answers.includes("?"))return;setBusy(true);setMessage("");try{const r=await conferAnswerSheet(exam.id,answers);if("error" in r)setMessage(r.error);else{setResult({...r.result,alternatives:exam.alternatives});setChecked(false);}}catch{setMessage("Não foi possível salvar.");}finally{setBusy(false);}}
 return <section className="space-y-4 rounded-2xl border border-[var(--rsa-line)] bg-[var(--rsa-surface)] p-4 sm:p-6">
 <label className="block text-sm font-medium">Prova e caderno<select disabled={busy} value={id} onChange={e=>choose(e.target.value)} className="mt-1 w-full rounded-xl border border-[var(--rsa-line)] bg-[var(--rsa-bg)] p-3"><option value="">Selecione a prova</option>{exams.map(e=><option key={e.id} value={e.id}>{e.title} · {e.question_count} questões</option>)}</select></label>
 {exam&&<><div className="flex flex-wrap items-center gap-2"><ExamDownloads key={exam.id} id={exam.id} scope="official" cardOnly={!exam.source_key} disabled={busy}/><p className="text-xs text-[var(--rsa-muted)]">Preencha diretamente abaixo ou envie uma foto da folha.</p></div>
 <form action={send} key={exam.id} className="space-y-3 rounded-xl border border-emerald-500/40 bg-emerald-500/5 p-4">
 <h2 className="font-semibold">Enviar cartão à monitora de simulados</h2>
 <p className="text-sm text-[var(--rsa-muted)]">Sem agendamento e sem consumir crédito. Receba a conferência das respostas e uma devolutiva personalizada em texto ou áudio, com orientações para seus próximos estudos. Tudo fica salvo no histórico.</p>
 <label className="block text-sm font-medium">Foto ou PDF do cartão-resposta (até 3 MB)<input disabled={busy} required name="sheet" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="mt-2 block w-full text-sm"/></label>
 <button type="submit" disabled={busy} className={button+" disabled:opacity-50"}>{busy?"Aguarde…":"Enviar à monitora"}</button>
 {uploadMessage&&<p role="status" className="text-sm">{uploadMessage}</p>}
 </form>
 <details className="space-y-3 rounded-xl border border-[var(--rsa-line)] p-4"><summary className="cursor-pointer font-semibold">Preencher cartão digital (opcional)</summary>
 <div className="flex items-center justify-between gap-2"><h2 className="font-semibold">Cartão digital</h2><span className="text-xs text-[var(--rsa-muted)]">{answers.filter(a=>a!=="?").length}/{answers.length} conferidas</span></div>
 <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{answers.map((a,i)=><div key={i} className="flex items-center gap-1 rounded-lg border border-[var(--rsa-line)] p-2"><strong className="min-w-7 text-xs">{(exam.original_start||1)+i}</strong>{[...exam.alternatives,"-"].map(v=><button type="button" key={v} disabled={busy} aria-label={"Questão "+((exam.original_start||1)+i)+": "+(v==="-"?"Em branco":v)} aria-pressed={a===v} onClick={()=>{setAnswers(old=>old.map((x,j)=>j===i?v:x));setChecked(false);setResult(null);}} className={"min-w-8 rounded-full border px-2 py-1 text-xs "+(a===v?"rsa-action font-bold":"border-[var(--rsa-line)]")}>{v==="-"?"–":v}</button>)}{a==="?"&&<span className="text-xs text-[var(--rsa-muted)]">?</span>}</div>)}</div>
 <p className="text-xs text-[var(--rsa-muted)]">– = em branco · ? = ainda não conferida. Nenhuma resposta é presumida.</p>
 <label className="flex items-start gap-2 text-sm"><input type="checkbox" disabled={busy||answers.includes("?")} checked={checked} onChange={e=>setChecked(e.target.checked)}/>Conferi todas as minhas marcações.</label>
 <button type="button" disabled={busy||!checked||answers.includes("?")} onClick={()=>void correct()} className={button+" disabled:opacity-50"}>Conferir gabarito e salvar resultado</button></details></>}
 {message&&<p role="status" className="text-sm">{message}</p>}{result&&<AutoResultCard result={result}/>}
 </section>;
}
