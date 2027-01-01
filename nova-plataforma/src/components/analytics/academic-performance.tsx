import Link from "next/link";
import {ArrowUpRight,BarChart3,TrendingUp} from "lucide-react";
import {monthly,ordered,round,percentage,type Series,type PerformancePoint,type PerformanceGroup} from "@/lib/academic-performance";
import {RankedBars,chartPanel} from "./performance";
const colors=["#278685","#6386ca","#ca8b38","#a879c2"];
const format=(n:number)=>n.toLocaleString("pt-BR",{maximumFractionDigits:1});
export function AcademicTrend({series,title="Evolução integrada",description,compact=false}:{series:Series[];title?:string;description?:string;compact?:boolean}){
 const data=series.map(s=>({...s,months:monthly(s.points)}));
 const keys=[...new Set(data.flatMap(s=>[...s.months.keys()]))].sort().slice(-12);
 // True calendar spacing: missing months are visible as gaps, not reported as zero.
 const all:string[]=[];
 if(keys.length){const start=new Date(keys[0]+"-01T12:00:00Z"),end=keys[keys.length-1];for(let d=start;d.toISOString().slice(0,7)<=end&&all.length<1440;d=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,1,12)))all.push(d.toISOString().slice(0,7));}
 const months=all.slice(-12);
 const x=(i:number)=>months.length===1?340:44+i*612/(months.length-1),y=(v:number)=>16+(100-v)*1.62;
 return <section className={chartPanel+" min-w-0"}><div className="flex items-start justify-between gap-3"><div><h3 className="text-base font-bold">{title}</h3><p className="mt-1 text-xs text-[var(--rsa-muted)]">{description||"Média mensal dos resultados válidos, em percentual. Escalas e dificuldades diferentes não são equivalentes."}</p></div><TrendingUp size={21} className="shrink-0 text-[var(--rsa-link)]"/></div>
 {months.length?<><div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-xs">{data.map((s,i)=><span key={s.label} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{background:colors[i%colors.length]}}/>{s.label}</span>)}</div>
 <div className="mt-3 overflow-x-auto"><svg viewBox="0 0 684 212" className="block min-w-[560px] w-full max-h-[260px]" role="img" aria-label={title+", média mensal de 0 a 100 por cento. Dados disponíveis na tabela abaixo."}>
 {[0,25,50,75,100].map(t=><g key={t}><line x1="44" y1={y(t)} x2="656" y2={y(t)} stroke="currentColor" opacity=".14"/><text x="37" y={y(t)+4} fontSize="11" fill="currentColor" opacity=".75" textAnchor="end">{t}%</text></g>)}
 {months.map((m,i)=><text key={m} x={x(i)} y="202" fontSize="11" fill="currentColor" opacity=".8" textAnchor="middle">{m.slice(5)+"/"+m.slice(2,4)}</text>)}
 {data.map((s,j)=><g key={s.label}>{months.map((m,i)=>{const p=s.months.get(m),previous=i?s.months.get(months[i-1]):null;if(!p)return null;return <g key={m}>{previous&&<line x1={x(i-1)} x2={x(i)} y1={y(previous.value)} y2={y(p.value)} stroke={colors[j%colors.length]} strokeWidth="3" strokeDasharray={j%2?"7 4":undefined}/>}<circle cx={x(i)} cy={y(p.value)} r="4.5" fill={colors[j%colors.length]} stroke="var(--rsa-surface)" strokeWidth="1.5"><title>{s.label}: {format(p.value)}% ({p.count} registro(s))</title></circle></g>})}</g>)}
 </svg></div><details className="mt-1 border-t border-[var(--rsa-line)] pt-3 text-xs"><summary className="cursor-pointer font-semibold">Ver valores do gráfico</summary><div className="mt-2 overflow-x-auto"><table className="w-full text-left"><thead><tr><th className="p-2">Mês</th>{data.map(s=><th key={s.label} className="p-2">{s.label}</th>)}</tr></thead><tbody>{months.map(m=><tr key={m} className="border-t border-[var(--rsa-line)]"><td className="p-2">{m.slice(5)+"/"+m.slice(0,4)}</td>{data.map(s=>{const p=s.months.get(m);return <td className="p-2" key={s.label}>{p?format(p.value)+"% · "+p.count:"—"}</td>})}</tr>)}</tbody></table></div></details></>:<div className="mt-5 flex min-h-28 items-center justify-center rounded-xl border border-dashed border-[var(--rsa-line)] p-4 text-center text-sm text-[var(--rsa-muted)]">Seus resultados aparecerão aqui assim que houver notas registradas.</div>}
 {compact&&<p className="mt-2 text-[11px] text-[var(--rsa-muted)]">Últimos 12 meses com dados disponíveis.</p>}</section>;
}
export function AcademicMetric({label,points,detail}:{label:string;points:PerformancePoint[];detail?:string}){
 const sorted=ordered(points),last=sorted.at(-1);
 return <div className={chartPanel}><p className="text-xs font-medium text-[var(--rsa-muted)]">{label}</p><div className="mt-2 flex items-baseline gap-2"><strong className="text-2xl font-bold tabular-nums">{last?format(last.score)+"/"+format(last.maximum):"—"}</strong>{last&&<span className="text-xs font-semibold text-[var(--rsa-link)]">{format(round(percentage(last)))}%</span>}</div><p className="mt-2 text-xs text-[var(--rsa-muted)]">{detail|| (last?last.label:"Sem resultado registrado")}</p></div>;
}
export function AcademicBreakdown({title,groups,description}:{title:string;groups:PerformanceGroup[];description:string}){
 return <section className={chartPanel}><h3 className="font-bold">{title}</h3><p className="mb-4 mt-1 text-xs text-[var(--rsa-muted)]">{description}</p><RankedBars max={100} unit="%" rows={groups.slice(0,12).map(g=>({label:g.label,value:round(g.correct/g.total*100),detail:format(g.correct)+" de "+format(g.total)}))}/></section>;
}
export function ResultTimeline({title,points}:{title:string;points:PerformancePoint[]}){
 return <section className={chartPanel}><h3 className="font-bold">{title}</h3>{!points.length?<p className="mt-3 text-sm text-[var(--rsa-muted)]">Nenhum resultado no período.</p>:<div className="mt-3 divide-y divide-[var(--rsa-line)]">{ordered(points).reverse().slice(0,30).map(p=><div key={p.id} className="flex items-start justify-between gap-3 py-3"><div className="min-w-0"><p className="break-words text-sm font-semibold">{p.label}</p><p className="mt-1 text-xs text-[var(--rsa-muted)]">{new Date(p.date).toLocaleDateString("pt-BR",{timeZone:"America/Recife"})} · {p.source}</p></div><div className="shrink-0 text-right"><strong className="tabular-nums">{format(p.score)}/{format(p.maximum)}</strong><p className="text-xs text-[var(--rsa-muted)]">{format(round(percentage(p)))}%</p></div></div>)}</div>}</section>;
}
export function PerformanceShortcut({href}:{href:string}){return <Link href={href} className="rsa-work-panel flex items-center justify-between gap-3 rounded-xl border border-[var(--rsa-line)] p-4 text-sm font-bold hover:opacity-85"><span className="flex items-center gap-3"><BarChart3 size={22}/> Meu desempenho</span><ArrowUpRight size={17}/></Link>}
