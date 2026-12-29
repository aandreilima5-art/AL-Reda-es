"use client";
import {conclusionLabels,difficultyLabels,coverageLabels,causeLabels} from "@/lib/pedagogy/labels";
import ExternalSheetImport from "@/components/simulado/external-sheet-import";
import {useState,useTransition} from "react";
import {useRouter} from "next/navigation";
import {saveDiagnostic} from "../../provas/actions";
import type {SimuladoExam,SimuladoDiagnostic} from "@/components/simulado/types";

export default function DiagnosticEditor({bookingId,exams,existing,previous,assessment}:{bookingId:string;exams:SimuladoExam[];existing:SimuladoDiagnostic|null;previous:{exam_title:string;correct_count:number;question_count:number;annulled_count:number;date:string}|null;assessment:any}) {
 const router=useRouter();
 const [examId,setExamId]=useState(existing?.exam_id||"");
 const exam=exams.find(e=>e.id===examId);
 const [answers,setAnswers]=useState<string[]>(existing?.answers||[]);
 const [notes,setNotes]=useState(existing?.notes||"");
 const [difficulty,setDifficulty]=useState(assessment?.difficulty||"");
 const [coverage,setCoverage]=useState(assessment?.coverage||"");
 const [conclusion,setConclusion]=useState(assessment?.conclusion||"");
 const [justification,setJustification]=useState(assessment?.justification||"");
 const [causes,setCauses]=useState<Record<string,string>>(assessment?.error_causes||{});
 const [bulk,setBulk]=useState("");
 const [message,setMessage]=useState("");
 const [pending,startTransition]=useTransition();
 const filled=answers.filter(Boolean).length;
 const correct=exam?.questions.filter((q,i)=>q.answer!=="X"&&answers[i]===q.answer).length||0;
 const wrong=exam?.questions.filter((q,i)=>q.answer!=="X"&&answers[i]&&answers[i]!=="-"&&answers[i]!==q.answer).length||0;
 function changeExam(id:string){if(filled&&!window.confirm("Trocar de prova e limpar as respostas atuais?"))return;const e=exams.find(x=>x.id===id);setExamId(id);setCauses({});setAnswers(e?.questions.map(q=>q.answer==="X"?"-":"")||[]);setBulk("");setMessage("");}
 function importAnswers(){
   if(!exam)return;
   const tokens=bulk.trim().toUpperCase().split(/[\s,;|]+/).filter(Boolean);
   if(tokens.length!==exam.question_count||tokens.some(t=>![...exam.alternatives,"-"].includes(t))){setMessage("Informe exatamente "+exam.question_count+" alternativas separadas por espaço, usando - para em branco.");return;}
   setAnswers(tokens.map((a,i)=>exam.questions[i]?.answer==="X"?"-":a));setCauses({});setMessage("Cartão-resposta preenchido. Confira antes de publicar.");
 }
 function publish(){
   if(!exam||filled!==exam.question_count){setMessage("Preencha todas as respostas, inclusive as deixadas em branco.");return;}
   if(!difficulty||!coverage||!conclusion||!justification.trim()){setMessage("Preencha a avaliação qualitativa e a justificativa.");return;}
   if(!window.confirm("Publicar este diagnóstico para o aluno e seu mentor? Confira se o cartão-resposta e a prova correspondem."))return;
   startTransition(async()=>{try{const r=await saveDiagnostic(bookingId,exam.id,answers,notes,{difficulty,coverage,conclusion,justification,causes:Object.fromEntries(Object.entries(causes).filter(([n,v])=>v&&exam.questions[Number(n)-1]?.answer!=="X"&&answers[Number(n)-1]!==exam.questions[Number(n)-1]?.answer))});setMessage(r.error||"Diagnóstico publicado para o aluno e seu mentor.");if(!r.error)router.refresh();}catch(e){setMessage(e instanceof Error?e.message:"Erro ao publicar.");}});
 }
 return <section className="mt-5 rounded-2xl border border-[#e1e7df] bg-white p-5">
  <label className="text-sm font-semibold">Prova cadastrada<select value={examId} onChange={e=>changeExam(e.target.value)} disabled={pending} className="mt-2 block w-full rounded-xl border border-[#dce4dc] bg-white px-3 py-3 text-sm"><option value="">Selecione a prova correspondente ao cartão-resposta</option>{exams.map(e=><option key={e.id} value={e.id}>{e.title} · {e.question_count} questões</option>)}</select></label>
  {!exams.length?<p className="mt-3 text-sm text-[#68756d]">As provas completas importadas pelo banco de questões aparecerão automaticamente aqui.</p>:null}
  {exam?<><div className="mt-4"><ExternalSheetImport key={exam.id} positions={exam.questions.map((q,i)=>({number:q.original_number??(exam.original_start??1)+i,annulled:q.answer==="X"}))} alternatives={exam.alternatives} disabled={pending} onImport={values=>{setAnswers(values.map(a=>a==="?"?"":a));setCauses({});setMessage("Confira as marcações com o cartão original antes de publicar.");}}/></div><details className="mt-4 rounded-lg bg-[#f3f6f1] p-3"><summary className="cursor-pointer text-sm font-semibold">Preencher respostas em lote</summary><p className="mt-2 text-xs">Cole as alternativas em ordem, separadas por espaço (por exemplo: A B C - E). Use - para em branco.</p><textarea rows={3} value={bulk} onChange={e=>setBulk(e.target.value)} className="mt-2 w-full rounded-lg border bg-white p-2 text-sm"/><button onClick={importAnswers} disabled={pending} className="mt-2 rounded-lg border bg-white px-4 py-2 text-sm font-semibold">Preencher cartão</button></details>
  <div className="mt-4 flex flex-wrap gap-4 text-sm"><strong>{filled}/{exam.question_count} preenchidas</strong><span className="text-[#477763]">{correct} acertos</span><span className="text-red-700">{wrong} erros</span></div>
  <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-6 lg:grid-cols-10">{exam.questions.map((q,i)=><label key={q.number} className={"rounded-lg border p-2 text-xs "+(answers[i]?(q.answer==="X"||answers[i]==="-"?"bg-gray-50":answers[i]===q.answer?"bg-green-50":"bg-red-50"):"bg-white")}><span className="font-semibold">Questão {q.original_number??q.number}</span><select aria-label={"Resposta da questão "+(q.original_number??q.number)} disabled={pending||q.answer==="X"} className="mt-1 w-full rounded-md border bg-white p-1.5 text-sm" value={q.answer==="X"?"-":answers[i]||""} onChange={e=>setAnswers(old=>old.map((a,j)=>j===i?e.target.value:a))}><option value="">—</option>{[...exam.alternatives,"-"].map(a=><option key={a} value={a}>{a==="-"?"Branco":a}</option>)}</select><span className="mt-1 block text-[11px] text-[#68756d]">Gab.: {q.answer==="X"?"Anulada":q.answer}</span></label>)}</div>
  <section className="mt-5 rounded-xl border border-[#dce4dc] bg-[#f5f6f1] p-4">
  <h2 className="font-semibold">Avaliação qualitativa interna</h2>
  <p className="mt-1 text-xs text-[#68756d]">A redução de acertos não equivale necessariamente a regressão. O aluno recebe o diagnóstico numérico e as orientações abaixo; esta avaliação fica restrita à equipe.</p>
  <div className="mt-3 grid gap-3 sm:grid-cols-3"><div className="rounded-lg bg-white p-3"><p className="text-xs">Simulado anterior</p><strong>{previous?previous.correct_count+"/"+(previous.question_count-previous.annulled_count):"Sem histórico"}</strong><p className="text-xs">{previous?.exam_title}</p></div><div className="rounded-lg bg-white p-3"><p className="text-xs">Atual (questões válidas)</p><strong>{correct}/{exam.question_count-exam.questions.filter(q=>q.answer==="X").length}</strong></div><div className="rounded-lg bg-white p-3"><p className="text-xs">Variação percentual</p><strong>{previous&&filled===exam.question_count&&previous.question_count>previous.annulled_count&&exam.question_count>exam.questions.filter(q=>q.answer==="X").length?((100*correct/(exam.question_count-exam.questions.filter(q=>q.answer==="X").length))-(100*previous.correct_count/(previous.question_count-previous.annulled_count))).toFixed(1)+" p.p.":"—"}</strong></div></div>
  <div className="mt-4 grid gap-3 sm:grid-cols-2">{[{label:"Dificuldade da prova",labels:difficultyLabels,value:difficulty,set:setDifficulty},{label:"Conteúdo já estudado",labels:coverageLabels,value:coverage,set:setCoverage},{label:"Conclusão pedagógica",labels:conclusionLabels,value:conclusion,set:setConclusion}].map(f=><label key={f.label} className="text-sm font-semibold">{f.label}<select value={f.value} onChange={e=>f.set(e.target.value)} className="mt-1 w-full rounded-lg border bg-white p-2 text-sm"><option value="">Selecione</option>{Object.entries(f.labels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>)}</div>
  <label className="mt-3 block text-sm font-semibold">Justificativa interna<textarea required value={justification} onChange={e=>setJustification(e.target.value)} maxLength={5000} rows={4} className="mt-1 w-full rounded-xl border bg-white p-3 text-sm" placeholder="Compare dificuldade, assunto, erros e evolução do aluno."/></label>
  <details className="mt-3 rounded-lg border bg-white p-3"><summary className="cursor-pointer text-sm font-semibold">Classificar erros e respostas em branco (opcional)</summary>{exam.questions.filter((q,i)=>answers[i]&&q.answer!=="X"&&q.answer!==answers[i]).map(q=><label key={q.number} className="mt-2 grid items-center gap-2 border-t pt-2 text-xs sm:grid-cols-2"><span>Questão {q.original_number??q.number} · {q.discipline} · {q.topic}</span><select className="rounded-lg border p-2" value={causes[q.number]||""} onChange={e=>setCauses(old=>({...old,[q.number]:e.target.value}))}><option value="">Sem classificação</option>{Object.entries(causeLabels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>)}</details>
  </section>
  <label className="mt-5 block text-sm font-semibold">Orientações para o aluno e mentor<textarea rows={4} maxLength={5000} value={notes} onChange={e=>setNotes(e.target.value)} className="mt-2 w-full rounded-xl border border-[#dce4dc] p-3 text-sm" placeholder="Pontos prioritários, estratégia de prova e observações do atendimento."/></label>
  <button disabled={pending||filled!==exam.question_count} onClick={publish} className="mt-4 rounded-xl bg-[#174638] px-4 py-3 text-sm font-semibold text-white disabled:opacity-50">{pending?"Salvando…":"Publicar diagnóstico"}</button><p className="mt-2 text-xs text-[#68756d]">O diagnóstico não altera a nota oficial ou o status do atendimento. Finalize a devolutiva na agenda após a consulta, se necessário.</p></>:null}
  <p role="status" className="mt-3 text-sm">{message}</p>
 </section>;
}
