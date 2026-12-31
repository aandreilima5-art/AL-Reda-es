import {OutcomeBar} from "@/components/analytics/performance";
import type {AutoResult} from "./auto-types";
import AreaPerformance from "./area-performance";
import AnswerSheetResult from "./answer-sheet-result";
export default function AutoResultCard({result:r}:{result:AutoResult}){
 const valid=r.question_count-r.annulled_count;
 return <article className="rounded-2xl border border-[var(--rsa-line)] bg-[var(--rsa-surface)] p-4 space-y-3">
 <div><h3 className="font-semibold">{r.exam_title}</h3><p className="text-xs text-[var(--rsa-muted)]">{new Date(r.created_at).toLocaleDateString("pt-BR",{timeZone:"America/Recife"})} · {valid?Math.round(100*r.correct_count/valid):"—"}% das válidas</p></div>
 <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{[["Acertos",r.correct_count],["Erros",r.wrong_count],["Em branco",r.blank_count],["Anuladas",r.annulled_count]].map(([name,value])=><div key={name} className="rounded-xl border border-[var(--rsa-line)] p-3"><p className="text-xs">{name}</p><strong className="text-xl">{value}</strong></div>)}</div>
 <OutcomeBar label="Resultado por questão" parts={[{label:"Acertos",value:r.correct_count,color:"success"},{label:"Erros",value:r.wrong_count,color:"danger"},{label:"Brancos",value:r.blank_count,color:"warn"},{label:"Anuladas",value:r.annulled_count,color:"muted"}]}/><AreaPerformance groups={r.groups}/>
 <details><summary className="cursor-pointer font-medium text-sm">Conferência questão por questão</summary><AnswerSheetResult detail={r.detail||[]} alternatives={r.alternatives}/></details>
 </article>;
}
