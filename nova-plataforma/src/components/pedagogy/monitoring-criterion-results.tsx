type CriterionResult={criterion_id:string;title:string;score:number|string|null;max_score:number|string;feedback?:string|null};
const number=(n:number|string)=>Number(n).toLocaleString("pt-BR",{maximumFractionDigits:2});
export default function MonitoringCriterionResults({rubric,criteria}:{rubric?:{title?:string}|null;criteria?:CriterionResult[]|null}){
 if(!Array.isArray(criteria)||!criteria.length)return null;
 return <section className="mt-4 space-y-3">
  <div><h3 className="font-semibold">Notas e devolutivas por competência</h3>{rubric?.title&&<p className="mt-1 text-xs opacity-75">Modelo: {rubric.title}</p>}</div>
  <div className="space-y-2">{criteria.map(c=><article key={c.criterion_id} className="rounded-xl border border-current/15 p-3">
   <div className="flex flex-wrap items-baseline justify-between gap-2"><h4 className="text-sm font-semibold">{c.title}</h4><strong className="text-lg tabular-nums">{c.score==null?"—":number(c.score)} <span className="text-xs font-normal opacity-75">/ {number(c.max_score)}</span></strong></div>
   {c.feedback&&<p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6">{c.feedback}</p>}
  </article>)}</div>
 </section>;
}
