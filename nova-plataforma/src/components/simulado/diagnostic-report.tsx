import AreaPerformance from "./area-performance";
import {OutcomeBar} from "@/components/analytics/performance";
import type { SimuladoDiagnostic } from "./types";
import { percent } from "./types";

export default function DiagnosticReport({report}:{report:SimuladoDiagnostic}) {
 const valid=report.question_count-report.annulled_count;
 const accuracy=percent(report.correct_count,valid);
 return <section className="mt-4 rounded-xl border border-[#dce4dc] bg-white p-4 text-[#20382d]">
  <h3 className="font-semibold text-[#174638]">{report.exam_title}</h3>
  <p className="mt-1 text-xs text-[#68756d]">Diagnóstico do cartão-resposta · {new Date(report.updated_at).toLocaleDateString("pt-BR",{timeZone:"America/Recife"})}</p>
  <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">{[["Acertos",report.correct_count],["Erros",report.wrong_count],["Em branco",report.blank_count],["Aproveitamento",accuracy===null?"—":accuracy.toLocaleString("pt-BR")+"%"]].map(([label,value])=><div key={label} className="rounded-lg bg-[#f3f6f1] p-3"><p className="text-xs text-[#68756d]">{label}</p><strong className="mt-1 block text-xl">{value}</strong></div>)}</div>
  <div className="mt-4"><OutcomeBar label="Resultado por questão" parts={[{label:"Acertos",value:report.correct_count,color:"success"},{label:"Erros",value:report.wrong_count,color:"danger"},{label:"Brancos",value:report.blank_count,color:"warn"},{label:"Anuladas",value:report.annulled_count,color:"muted"}]}/></div>
  {report.annulled_count>0?<p className="mt-2 text-xs text-[#68756d]">{report.annulled_count} questões anuladas, excluídas do aproveitamento.</p>:null}
  <p className="mt-1 text-xs text-[#68756d]">Percentual bruto de acertos, não corresponde à nota TRI.</p>
  <div className="mt-4"><AreaPerformance groups={report.groups||[]}/></div>
  {report.notes?<div className="mt-3 rounded-lg bg-[#f3f6f1] p-3"><p className="text-xs font-semibold">Orientações do monitor</p><p className="mt-1 whitespace-pre-wrap text-sm">{report.notes}</p></div>:null}
 </section>;
}
