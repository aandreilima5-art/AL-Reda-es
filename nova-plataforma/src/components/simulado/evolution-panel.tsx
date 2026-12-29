import {evolution,type Attempt,type EvolutionRow} from "@/lib/simulado-evolution";
import type {DiagnosticGroup} from "./types";
const date=(v:string)=>new Date(v).toLocaleDateString("pt-BR",{timeZone:"America/Recife"});
const pct=(correct:number,total:number)=>total>0?(100*correct/total).toLocaleString("pt-BR",{maximumFractionDigits:1})+"%":"—";
function Rows({rows,latest}:{rows:EvolutionRow[];latest?:Attempt}){
 if(!rows.length)return <p className="text-sm text-[var(--rsa-muted)]">Nenhum conteúdo classificado neste nível.</p>;
 return <div className="overflow-x-auto"><table className="w-full min-w-[630px] text-left text-xs"><thead className="text-[var(--rsa-muted)]"><tr>{["Conteúdo","Referência","Atual","Variação","Leitura pedagógica"].map(h=><th key={h} className="p-2">{h}</th>)}</tr></thead><tbody>{rows.map(r=><tr key={r.key} className="border-t border-[var(--rsa-line)]">
 <td className="p-2"><strong>{r.current.subtopic||r.current.topic||r.current.discipline}</strong>{r.current.topic&&<p className="text-[var(--rsa-muted)]">{r.current.discipline}{r.current.subtopic?" · "+r.current.topic:""}</p>}</td>
 <td className="p-2">{r.previous?<><strong>{r.previous.correct}/{r.previous.total}</strong> · {pct(r.previous.correct,r.previous.total)}<p>{r.previous.wrong} erros · {r.previous.blank} brancos</p>{r.reference?.id!==latest?.id&&r.reference&&<p className="mt-1 text-[var(--rsa-muted)]">{r.reference.exam_title} · {date(r.reference.date)}</p>}</>:"Não avaliado no histórico"}</td>
 <td className="p-2"><strong>{r.current.correct}/{r.current.total}</strong> · {pct(r.current.correct,r.current.total)}<p>{r.current.wrong} erros · {r.current.blank} brancos</p></td>
 <td className="p-2 font-semibold">{r.delta===null?"—":(r.delta>0?"+":"")+r.delta.toLocaleString("pt-BR")+" p.p."}</td>
 <td className="p-2"><p className={"font-semibold "+(r.current.correct<r.current.total?"text-amber-700 dark:text-amber-300":"text-emerald-700 dark:text-emerald-300")}>{r.status}</p>{r.small&&<p className="text-[var(--rsa-muted)]">Poucas questões; interpretar com cautela.</p>}</td>
 </tr>)}</tbody></table></div>;
}
export default function EvolutionPanel({groups,history,examTitle,examId,currentDate,error=false,complete=true}:{groups:DiagnosticGroup[];history:Attempt[];examTitle:string;examId?:string;currentDate?:string;error?:boolean;complete?:boolean}){
 const latest=history[0];
 const {rows,absent}=evolution(groups,history);
 const disciplines=evolution(groups,history,"discipline"),subtopics=evolution(groups,history,"subtopic");
 const total=groups.reduce((n,g)=>n+g.total-g.annulled,0),correct=groups.reduce((n,g)=>n+g.correct,0);
 const priorities=rows.filter(r=>r.current.correct<r.current.total).slice(0,5);
 const gains=rows.filter(r=>r.delta!==null&&r.delta>0).slice(0,5);
 return <section className="space-y-4 rounded-xl border border-[var(--rsa-line)] bg-[var(--rsa-surface)] p-4 text-[var(--rsa-text)]">
 <div><h2 className="text-lg font-semibold">Evolução pedagógica do aluno</h2><p className="mt-1 text-xs text-[var(--rsa-muted)]">Comparação de acertos brutos, excluindo as questões anuladas. Não é nota TRI nem conclusão automática de regressão.</p></div>
 {error?<p role="alert" className="text-sm">Não foi possível consultar o histórico. Atualize a página antes de interpretar a evolução.</p>:!complete?<p className="text-sm text-[var(--rsa-muted)]">Preencha e confira todas as respostas para exibir a análise comparativa.</p>:<>
 <div className="grid gap-2 sm:grid-cols-2"><div className="rounded-lg border border-[var(--rsa-line)] p-3"><p className="text-xs text-[var(--rsa-muted)]">Simulado atual{currentDate?" · "+date(currentDate):""}</p><strong>{correct}/{total} · {pct(correct,total)}</strong><p className="text-xs">{examTitle}</p></div><div className="rounded-lg border border-[var(--rsa-line)] p-3"><p className="text-xs text-[var(--rsa-muted)]">Último resultado registrado anteriormente</p>{latest?<><strong>{latest.correct_count}/{latest.question_count-latest.annulled_count} · {pct(latest.correct_count,latest.question_count-latest.annulled_count)}</strong><p className="text-xs">{latest.exam_title} · {date(latest.date)} · {latest.source}</p></>:<p className="text-sm">Primeiro registro disponível.</p>}</div></div>
 {latest&&examId===latest.exam_id&&<p className="rounded-lg bg-amber-500/10 p-3 text-xs">A referência é da mesma prova. Pode ser uma repetição ou revisão do mesmo cartão, não necessariamente um novo desempenho independente.</p>}
 <div className="grid gap-3 sm:grid-cols-2"><div className="rounded-lg border border-[var(--rsa-line)] p-3"><h3 className="text-sm font-semibold">Revisão prioritária</h3>{priorities.length?<ul className="mt-2 space-y-2 text-sm">{priorities.map(r=><li key={r.key}><strong>{r.current.discipline} · {r.current.topic}</strong><p className="text-xs text-[var(--rsa-muted)]">{r.status} · {r.current.wrong} erros, {r.current.blank} brancos</p></li>)}</ul>:<p className="mt-2 text-xs">Nenhuma dificuldade identificada nos conteúdos avaliados.</p>}</div><div className="rounded-lg border border-[var(--rsa-line)] p-3"><h3 className="text-sm font-semibold">Melhoras observadas</h3>{gains.length?<ul className="mt-2 space-y-2 text-sm">{gains.map(r=><li key={r.key}><strong>{r.current.discipline} · {r.current.topic}</strong><p className="text-xs text-[var(--rsa-muted)]">{r.previous?.correct}/{r.previous?.total} → {r.current.correct}/{r.current.total} · +{r.delta} p.p.</p></li>)}</ul>:<p className="mt-2 text-xs">Sem melhora comparável registrada neste resultado.</p>}</div></div>
 <h3 className="font-semibold">Comparação por assunto</h3><p className="text-xs text-[var(--rsa-muted)]">Se o assunto não caiu no último simulado, usamos sua ocorrência mais recente nos últimos 30 resultados anteriores, quando disponível.</p><Rows rows={rows} latest={latest}/>
 <details><summary className="cursor-pointer font-semibold text-sm">Comparação por disciplina ({disciplines.rows.length})</summary><Rows rows={disciplines.rows} latest={latest}/></details>
 <details><summary className="cursor-pointer font-semibold text-sm">Comparação por subassunto ({subtopics.rows.length})</summary><Rows rows={subtopics.rows} latest={latest}/></details>
 {absent.length>0&&<details><summary className="cursor-pointer font-semibold text-sm">Assuntos do último simulado não avaliados agora ({absent.length})</summary><p className="mt-2 text-xs text-[var(--rsa-muted)]">Não é possível concluir se houve melhora ou piora nestes conteúdos.</p><ul className="mt-2 space-y-1 text-xs">{absent.map(g=><li key={g.discipline+":"+g.topic}>{g.discipline} · {g.topic} ({g.correct}/{g.total} anteriormente)</li>)}</ul></details>}
 <p className="text-xs text-[var(--rsa-muted)]">Confirme a dificuldade e se o conteúdo já foi estudado. Provas diferentes, amostras pequenas e classificação divergente podem alterar o percentual; uma falha após acerto anterior sinaliza investigação, não erro de atenção comprovado.</p>
 </>}
 </section>;
}
