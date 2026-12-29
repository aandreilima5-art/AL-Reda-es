import {OutcomeBar} from "@/components/analytics/performance";
import type {AutoResult} from "./auto-types";
const labels={correct:"Acertou",wrong:"Errou",blank:"Em branco",annulled:"Anulada"};
export default function AutoResultCard({result:r}:{result:AutoResult}){
 const valid=r.question_count-r.annulled_count;
 return <article className="rounded-2xl border border-[var(--rsa-line)] bg-[var(--rsa-surface)] p-4 space-y-3">
 <div><h3 className="font-semibold">{r.exam_title}</h3><p className="text-xs text-[var(--rsa-muted)]">{new Date(r.created_at).toLocaleDateString("pt-BR",{timeZone:"America/Recife"})} · {valid?Math.round(100*r.correct_count/valid):"—"}% das válidas</p></div>
 <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{[["Acertos",r.correct_count],["Erros",r.wrong_count],["Em branco",r.blank_count],["Anuladas",r.annulled_count]].map(([name,value])=><div key={name} className="rounded-xl border border-[var(--rsa-line)] p-3"><p className="text-xs">{name}</p><strong className="text-xl">{value}</strong></div>)}</div>
 <OutcomeBar label="Resultado por questão" parts={[{label:"Acertos",value:r.correct_count,color:"success"},{label:"Erros",value:r.wrong_count,color:"danger"},{label:"Brancos",value:r.blank_count,color:"warn"},{label:"Anuladas",value:r.annulled_count,color:"muted"}]}/><details><summary className="cursor-pointer font-medium text-sm">Desempenho por conteúdo</summary><div className="mt-2 divide-y divide-[var(--rsa-line)]">{[...r.groups].filter(g=>g.total>g.annulled).sort((a,b)=>b.wrong+b.blank-a.wrong-a.blank).map(g=><div key={JSON.stringify([g.discipline,g.topic,g.subtopic])} className="py-2 text-xs"><strong>{g.discipline} · {g.topic}{g.subtopic?" · "+g.subtopic:""}</strong><p>{g.correct}/{g.total-g.annulled} acertos · {g.wrong} erros · {g.blank} em branco</p></div>)}</div></details>
 <details><summary className="cursor-pointer font-medium text-sm">Conferência questão por questão</summary><div className="mt-2 overflow-x-auto"><table className="w-full text-left text-xs"><thead><tr><th>Questão</th><th>Marcada</th><th>Gabarito</th><th>Resultado</th></tr></thead><tbody>{r.detail.map(d=><tr key={d.number} className="border-t border-[var(--rsa-line)]"><td className="py-2">{d.number}</td><td>{d.selected}</td><td>{d.answer==="X"?"Anulada":d.answer}</td><td>{labels[d.result]}</td></tr>)}</tbody></table></div></details>
 </article>;
}
