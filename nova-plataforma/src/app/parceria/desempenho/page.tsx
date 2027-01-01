import Link from "next/link";
import {redirect} from "next/navigation";
import {partnerReport} from "@/lib/partnerships/report";
import {currentMonth,monthLabel} from "@/lib/partnerships/analytics";
import {Portal,Metric,card,action} from "../ui";
import {requirePartner} from "@/lib/partnerships/server";
import PartnerStudentPerformance from "./student-performance";
import {RankedBars,chartPanel,OutcomeBar} from "@/components/analytics/performance";
import {Download,FileSpreadsheet} from "lucide-react";
export default async function Performance({searchParams}:{searchParams:Promise<{mes?:string;turma?:string;periodo?:string}>}){
 const {mes,turma,periodo}=await searchParams;
 const ctx=await requirePartner();
 if(ctx.member.role==="student")return <PartnerStudentPerformance ctx={ctx} periodInput={periodo}/>;
 const report=await partnerReport(mes||currentMonth(),turma);
 if(!report)redirect("/parceria");
 const {institution,classes,rows,stats,month,classId}=report;
 const q=new URLSearchParams({mes:month,...classId?{turma:classId}:{}});
 const button="inline-flex items-center gap-2 rounded-xl border border-[var(--rsa-line)] px-4 py-3 text-sm font-semibold";
 const total=(k:"sent"|"pending"|"written"|"video")=>rows.reduce((n,s)=>n+s[k],0);
 return <Portal institution={institution}><Link href="/parceria" className="text-sm text-[var(--rsa-link)]">← Visão geral</Link><div data-rsa-page-title="cluster"><h2 className="text-2xl font-bold">Desempenho e utilização</h2></div>
 <form className={card+" flex flex-wrap items-end gap-3"} method="get"><label className="text-sm">Turma<select name="turma" defaultValue={classId} className="mt-1 block rounded-lg border border-[var(--rsa-line)] bg-[var(--rsa-surface)] p-2"><option value="">Todas</option>{classes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><label className="text-sm">Mês<input name="mes" type="month" defaultValue={month==="all"?"":month} className="mt-1 block rounded-lg border border-[var(--rsa-line)] bg-[var(--rsa-surface)] p-2"/></label><button className={action}>Aplicar filtros</button><Link href={"/parceria/desempenho?mes=all"+(classId?"&turma="+classId:"")} className={button}>Todo histórico</Link></form>
 <p className="text-sm opacity-70">{monthLabel(month)} · {rows.length} alunos ativos</p>
 <div className="grid grid-cols-2 gap-3 lg:grid-cols-4"><Metric label="Envios escritos" value={total("sent")}/><Metric label="Devolutivas escritas" value={total("written")}/><Metric label="Devolutivas por vídeo" value={total("video")}/><Metric label="Pendências atuais na fila geral" value={total("pending")}/></div>
 <div className="grid grid-cols-2 gap-3"><Metric label="Última nota média no período" value={stats.average===null?"—":stats.average.toFixed(1)+"%"} detail={stats.latest.size+" alunos com nota"}/><Metric label="Evolução média no período" value={stats.evolution===null?"—":stats.evolution.toFixed(1)+" p.p."} detail="Apenas alunos com duas ou mais notas"/></div>
 <div className="grid gap-3 lg:grid-cols-2"><section className={chartPanel}><h3 className="mb-4 font-semibold">Avaliações por modalidade</h3><OutcomeBar label="Devolutivas no período" parts={[{label:"Escritas",value:total("written"),color:"success"},{label:"Por vídeo",value:total("video"),color:"action"}]}/></section><section className={chartPanel}><h3 className="mb-4 font-semibold">Última média por turma</h3><RankedBars unit="%" max={100} rows={classes.flatMap(c=>{const scored=rows.filter(s=>s.class_id===c.id&&s.latest&&s.latest.maximum&&s.latest.score!==null);return scored.length?[{label:c.name,value:Math.round(scored.reduce((sum,s)=>sum+s.latest!.score!/s.latest!.maximum!*100,0)/scored.length*10)/10,detail:scored.length+" aluno(s) avaliados"}]:[]})}/></section></div>
 <section className={card}><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">Acompanhamento por aluno</h3><div className="flex flex-wrap gap-2"><a className={button} href={"/parceria/relatorio/pdf?"+q}><Download size={16}/> PDF</a><a className={button} href={"/parceria/relatorio?tipo=resumo&"+q}><FileSpreadsheet size={16}/> CSV resumo</a><a className={button} href={"/parceria/relatorio?"+q}>CSV notas</a></div></div>
 <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[850px] text-left text-sm"><thead><tr className="border-b border-[var(--rsa-line)] text-xs opacity-80">{["Aluno / turma","Envios","Pendências atuais","Escritas","Vídeo","Última nota","Débitos corr. / vídeo","Saldos corr. / vídeo"].map(t=><th key={t} className="p-2">{t}</th>)}</tr></thead><tbody>{rows.map(s=><tr key={s.user_id} className="border-b border-[var(--rsa-line)]"><td className="p-2"><Link className="font-semibold text-[var(--rsa-link)]" href={"/parceria/alunos?aluno="+s.user_id+(classId?"&turma="+classId:"")}>{s.name}</Link><p className="text-xs opacity-70">{classes.find(c=>c.id===s.class_id)?.name}</p></td>{[s.sent,s.pending,s.written,s.video,s.latest?s.latest.score+"/"+s.latest.maximum:"—",s.essay.debited+" / "+s.monitoring.debited,s.essay.balance+" / "+s.monitoring.balance].map((v,i)=><td key={i} className="p-2 tabular-nums">{v}</td>)}</tr>)}</tbody></table>{!rows.length&&<p className="py-4 text-sm opacity-70">Nenhum aluno ativo no escopo selecionado.</p>}</div><p className="mt-3 text-xs opacity-70">Envios, devolutivas e débitos referem-se ao período selecionado. Pendências e saldos refletem o estado atual. Débitos são brutos; estornos aparecem no saldo. Vídeos podem consumir um crédito de cada carteira.</p></section>
 </Portal>;
}
