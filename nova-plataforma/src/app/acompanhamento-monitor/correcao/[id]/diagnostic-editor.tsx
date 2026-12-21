"use client";
import {useState,useTransition} from "react";
import {useRouter} from "next/navigation";
import {saveDiagnostic} from "../../provas/actions";
import type {SimuladoExam,SimuladoDiagnostic} from "@/components/simulado/types";

export default function DiagnosticEditor({bookingId,exams,existing}:{bookingId:string;exams:SimuladoExam[];existing:SimuladoDiagnostic|null}) {
 const router=useRouter();
 const [examId,setExamId]=useState(existing?.exam_id||"");
 const exam=exams.find(e=>e.id===examId);
 const [answers,setAnswers]=useState<string[]>(existing?.answers||[]);
 const [notes,setNotes]=useState(existing?.notes||"");
 const [bulk,setBulk]=useState("");
 const [message,setMessage]=useState("");
 const [pending,startTransition]=useTransition();
 const filled=answers.filter(Boolean).length;
 const correct=exam?.questions.filter((q,i)=>q.answer!=="X"&&answers[i]===q.answer).length||0;
 const wrong=exam?.questions.filter((q,i)=>q.answer!=="X"&&answers[i]&&answers[i]!=="-"&&answers[i]!==q.answer).length||0;
 function changeExam(id:string){if(filled&&!window.confirm("Trocar de prova e limpar as respostas atuais?"))return;const e=exams.find(x=>x.id===id);setExamId(id);setAnswers(Array(e?.question_count||0).fill(""));setBulk("");setMessage("");}
 function importAnswers(){
   if(!exam)return;
   const tokens=bulk.trim().toUpperCase().split(/[\s,;|]+/).filter(Boolean);
   if(tokens.length!==exam.question_count||tokens.some(t=>![...exam.alternatives,"-"].includes(t))){setMessage("Informe exatamente "+exam.question_count+" alternativas separadas por espaço, usando - para em branco.");return;}
   setAnswers(tokens);setMessage("Cartão-resposta preenchido. Confira antes de publicar.");
 }
 function publish(){
   if(!exam||filled!==exam.question_count){setMessage("Preencha todas as respostas, inclusive as deixadas em branco.");return;}
   if(!window.confirm("Publicar este diagnóstico para o aluno e seu mentor? Confira se o cartão-resposta e a prova correspondem."))return;
   startTransition(async()=>{try{const r=await saveDiagnostic(bookingId,exam.id,answers,notes);setMessage(r.error||"Diagnóstico publicado para o aluno e seu mentor.");if(!r.error)router.refresh();}catch(e){setMessage(e instanceof Error?e.message:"Erro ao publicar.");}});
 }
 return <section className="mt-5 rounded-2xl border border-[#e1e7df] bg-white p-5">
  <label className="text-sm font-semibold">Prova cadastrada<select value={examId} onChange={e=>changeExam(e.target.value)} disabled={pending} className="mt-2 block w-full rounded-xl border border-[#dce4dc] bg-white px-3 py-3 text-sm"><option value="">Selecione a prova correspondente ao cartão-resposta</option>{exams.map(e=><option key={e.id} value={e.id}>{e.title} · {e.question_count} questões</option>)}</select></label>
  {!exams.length?<p className="mt-3 text-sm text-[#68756d]">Publique uma prova no banco de provas para poder corrigir o cartão-resposta.</p>:null}
  {exam?<><details className="mt-4 rounded-lg bg-[#f3f6f1] p-3"><summary className="cursor-pointer text-sm font-semibold">Preencher respostas em lote</summary><p className="mt-2 text-xs">Cole as alternativas em ordem, separadas por espaço (por exemplo: A B C - E). Use - para em branco.</p><textarea rows={3} value={bulk} onChange={e=>setBulk(e.target.value)} className="mt-2 w-full rounded-lg border bg-white p-2 text-sm"/><button onClick={importAnswers} disabled={pending} className="mt-2 rounded-lg border bg-white px-4 py-2 text-sm font-semibold">Preencher cartão</button></details>
  <div className="mt-4 flex flex-wrap gap-4 text-sm"><strong>{filled}/{exam.question_count} preenchidas</strong><span className="text-[#477763]">{correct} acertos</span><span className="text-red-700">{wrong} erros</span></div>
  <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-6 lg:grid-cols-10">{exam.questions.map((q,i)=><label key={q.number} className={"rounded-lg border p-2 text-xs "+(answers[i]?(q.answer==="X"||answers[i]==="-"?"bg-gray-50":answers[i]===q.answer?"bg-green-50":"bg-red-50"):"bg-white")}><span className="font-semibold">Questão {q.number}</span><select aria-label={"Resposta da questão "+q.number} disabled={pending} className="mt-1 w-full rounded-md border bg-white p-1.5 text-sm" value={answers[i]||""} onChange={e=>setAnswers(old=>old.map((a,j)=>j===i?e.target.value:a))}><option value="">—</option>{[...exam.alternatives,"-"].map(a=><option key={a} value={a}>{a==="-"?"Branco":a}</option>)}</select><span className="mt-1 block text-[11px] text-[#68756d]">Gab.: {q.answer==="X"?"Anulada":q.answer}</span></label>)}</div>
  <label className="mt-5 block text-sm font-semibold">Orientações para o aluno e mentor<textarea rows={4} maxLength={5000} value={notes} onChange={e=>setNotes(e.target.value)} className="mt-2 w-full rounded-xl border border-[#dce4dc] p-3 text-sm" placeholder="Pontos prioritários, estratégia de prova e observações do atendimento."/></label>
  <button disabled={pending||filled!==exam.question_count} onClick={publish} className="mt-4 rounded-xl bg-[#174638] px-4 py-3 text-sm font-semibold text-white disabled:opacity-50">{pending?"Salvando…":"Publicar diagnóstico"}</button><p className="mt-2 text-xs text-[#68756d]">O diagnóstico não altera a nota oficial ou o status do atendimento. Finalize a devolutiva na agenda após a consulta, se necessário.</p></>:null}
  <p role="status" className="mt-3 text-sm">{message}</p>
 </section>;
}
