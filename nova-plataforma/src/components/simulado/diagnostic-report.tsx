import {OutcomeBar} from "@/components/analytics/performance";
import type { SimuladoDiagnostic } from "./types";
import { percent } from "./types";

export default function DiagnosticReport({report}:{report:SimuladoDiagnostic}) {
 const valid=report.question_count-report.annulled_count;
 const accuracy=percent(report.correct_count,valid);
 const disciplines=new Map<string,{total:number;correct:number;wrong:number;blank:number;annulled:number}>();
 for(const g of report.groups||[]) {
   const d=disciplines.get(g.discipline)||{total:0,correct:0,wrong:0,blank:0,annulled:0};
   d.total+=g.total;d.correct+=g.correct;d.wrong+=g.wrong;d.blank+=g.blank;d.annulled+=g.annulled;disciplines.set(g.discipline,d);
 }
 return <section className="mt-4 rounded-xl border border-[#dce4dc] bg-white p-4 text-[#20382d]">
  <h3 className="font-semibold text-[#174638]">{report.exam_title}</h3>
  <p className="mt-1 text-xs text-[#68756d]">Diagnóstico do cartão-resposta · {new Date(report.updated_at).toLocaleDateString("pt-BR",{timeZone:"America/Recife"})}</p>
  <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">{[["Acertos",report.correct_count],["Erros",report.wrong_count],["Em branco",report.blank_count],["Aproveitamento",accuracy===null?"—":accuracy.toLocaleString("pt-BR")+"%"]].map(([label,value])=><div key={label} className="rounded-lg bg-[#f3f6f1] p-3"><p className="text-xs text-[#68756d]">{label}</p><strong className="mt-1 block text-xl">{value}</strong></div>)}</div>
  <div className="mt-4"><OutcomeBar label="Resultado por questão" parts={[{label:"Acertos",value:report.correct_count,color:"success"},{label:"Erros",value:report.wrong_count,color:"danger"},{label:"Brancos",value:report.blank_count,color:"warn"},{label:"Anuladas",value:report.annulled_count,color:"muted"}]}/></div>
  {report.annulled_count>0?<p className="mt-2 text-xs text-[#68756d]">{report.annulled_count} questões anuladas, excluídas do aproveitamento.</p>:null}
  <p className="mt-1 text-xs text-[#68756d]">Percentual bruto de acertos, não corresponde à nota TRI.</p>
  <h4 className="mt-4 text-sm font-semibold">Desempenho por disciplina</h4>
  <div className="mt-2 space-y-2">{[...disciplines].map(([name,d])=>{const p=percent(d.correct,d.total-d.annulled);return <div key={name}><div className="flex justify-between gap-2 text-xs"><span>{name}</span><span>{d.correct}/{d.total-d.annulled} · {p===null?"—":p.toLocaleString("pt-BR")+"%"}</span></div><div className="mt-1 h-2 rounded-full bg-[#e5e9e2]"><div className="h-full rounded-full bg-[#477763]" style={{width:(p||0)+"%"}}/></div></div>;})}</div>
  <details className="mt-4 rounded-lg border border-[#e1e7df] p-3" open><summary className="cursor-pointer text-sm font-semibold">Assuntos e subassuntos para revisar</summary><div className="mt-3 overflow-x-auto"><table className="min-w-[460px] w-full text-left text-xs"><thead><tr className="text-[#68756d]"><th className="p-2">Disciplina / conteúdo</th><th className="p-2">Acertos</th><th className="p-2">Erros</th><th className="p-2">Branco</th></tr></thead><tbody>{(report.groups||[]).map((g,i)=><tr key={i} className="border-t border-[#e1e7df]"><td className="p-2"><b>{g.discipline}</b><br/>{g.topic}{g.subtopic?" · "+g.subtopic:""}</td><td className="p-2">{g.correct}/{g.total-g.annulled}</td><td className="p-2">{g.wrong}</td><td className="p-2">{g.blank}</td></tr>)}</tbody></table></div><p className="mt-2 text-xs text-[#68756d]">Os erros e questões em branco indicam temas para investigar; não determinam sozinhos a causa da dificuldade.</p></details>
  {report.notes?<div className="mt-3 rounded-lg bg-[#f3f6f1] p-3"><p className="text-xs font-semibold">Orientações do monitor</p><p className="mt-1 whitespace-pre-wrap text-sm">{report.notes}</p></div>:null}
 </section>;
}
