import Link from "next/link";
import {requirePartner} from "@/lib/partnerships/server";
import {loadResults,summarize} from "@/lib/partnerships/results";
import {filterPoints} from "@/lib/academic-performance";
import {partnerPerformance} from "@/lib/partnerships/performance";
import {AcademicTrend,AcademicMetric,AcademicBreakdown,ResultTimeline} from "@/components/analytics/academic-performance";
import {Portal,Suspended,card} from "../ui";
export default async function PartnerStudentPerformance({ctx,periodInput}:{ctx:Awaited<ReturnType<typeof requirePartner>>;periodInput?:string}){
 if(!ctx.active)return <Suspended institution={ctx.institution}/>;
 const {member,db,institution}=ctx;
 const period=["3","6","12","all"].includes(periodInput||"")?periodInput!:"6";
 const [data,themes]=await Promise.all([loadResults(db,[member.user_id],false),db.from("partner_themes").select("id").eq("institution_id",institution.id).eq("kind","simulation")]);
 if(themes.error)throw Error("Não foi possível consultar as atividades institucionais.");
 const split=partnerPerformance(data.results,data.submissions,new Set((themes.data||[]).map(t=>t.id)));
 const essays=filterPoints(split.essays,period),simulations=filterPoints(split.simulations,period);
 const latest=summarize(data.results).latest.get(member.user_id);
 return <Portal institution={institution}><div data-rsa-page-title="cluster"><Link href="/parceria" className="text-sm font-semibold text-[var(--rsa-link)]">← Meu painel</Link><h2 className="mt-2 text-2xl font-bold">Meu desempenho</h2></div>
 <div className="flex flex-wrap items-center gap-2">{[["3","3 meses"],["6","6 meses"],["12","12 meses"],["all","Histórico"]].map(([key,label])=><Link key={key} href={"/parceria/desempenho?periodo="+key} aria-current={key===period?"true":undefined} className={"rounded-lg border border-[var(--rsa-line)] px-3 py-2 text-sm font-semibold "+(key===period?"rsa-action":"")}>{label}</Link>)}</div>
 <div className="grid grid-cols-2 gap-3"><AcademicMetric label="Última redação" points={essays}/><AcademicMetric label="Último simulado de redação" points={simulations}/></div>
 <AcademicTrend series={[{label:"Redações",points:essays},{label:"Simulados de redação",points:simulations}]} description="Média percentual mensal das avaliações publicadas. Os simulados institucionais são propostas de redação; não são provas objetivas."/>
 <div className="grid gap-3 md:grid-cols-2"><AcademicBreakdown title="Competências da última avaliação" groups={latest?.criteria.map(c=>({label:c.title,correct:c.score,total:c.max}))||[]} description="Última avaliação publicada de qualquer período."/><section className={card}><h3 className="font-bold">Acompanhamento de atividades</h3><p className="mt-3 text-sm">{data.submissions.filter(s=>["submitted","assigned","in_review"].includes(s.status)).length} redações aguardando correção.</p><Link href="/parceria/redacoes" className="mt-4 inline-block text-sm font-semibold text-[var(--rsa-link)]">Enviar e acompanhar redações →</Link><p className="mt-4 text-xs opacity-70">O banco de questões e os simulados objetivos não integram os planos institucionais atuais.</p></section></div>
 <ResultTimeline title="Avaliações publicadas" points={[...essays,...simulations]}/></Portal>;
}
