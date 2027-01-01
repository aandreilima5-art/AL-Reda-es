import Link from "next/link";
import {redirect} from "next/navigation";
import {getRequestUser,createSupabaseServerClient} from "@/lib/supabase/server";
import {getWorkspaceContext} from "@/lib/workspace-context";
import {getPartnerMember} from "@/lib/partnerships/server";
import {loadOwnEssayPerformance,loadOwnSimulationPerformance} from "@/lib/academic-performance-server";
import {filterPoints,round} from "@/lib/academic-performance";
import {AcademicTrend,AcademicMetric,AcademicBreakdown,ResultTimeline} from "@/components/analytics/academic-performance";
import QuestionStats from "@/components/question-bank/stats";
import {chartPanel} from "@/components/analytics/performance";
import type {Stats} from "@/lib/question-bank/types";
const tabs=[["geral","Visão geral"],["redacoes","Redações"],["simulados","Simulados"],["questoes","Banco de questões"]];
export default async function StudentPerformance({searchParams}:{searchParams:Promise<{tab?:string;periodo?:string}>}){
 const user=await getRequestUser();if(!user)redirect("/login");
 if(await getPartnerMember(user.id))redirect("/parceria/desempenho");
 const access=await getWorkspaceContext(user.id);if(!access.hasProfile||access.role!=="student")redirect("/");
 const q=await searchParams,tab=tabs.some(([key])=>key===q.tab)?q.tab!:"geral",period=["3","6","12","all"].includes(q.periodo||"")?q.periodo!:"6";
 const db=await createSupabaseServerClient();
 const [essays,qb]=await Promise.all([loadOwnEssayPerformance(db,user.id),db.rpc("qb_stats")]);
 const stats=qb.error?null:qb.data as Stats|null;
 const sims=await loadOwnSimulationPerformance(db,user.id,stats);
 const written=filterPoints(essays.points,period),cards=filterPoints(sims.cards,period),meetings=filterPoints(sims.meetings,period),runs=filterPoints(sims.runs,period);
 const series=[{label:"Redações",points:written},{label:"Gabaritos oficiais",points:cards},{label:"Simulados e listas digitais",points:runs},{label:"Diagnósticos do monitor",points:meetings}];
 const url=(key:string,p=period)=>"/student/desempenho?"+new URLSearchParams({tab:key,periodo:p});
 const link="rounded-xl border border-[var(--rsa-line)] px-3 py-2 text-sm font-semibold hover:bg-[var(--rsa-accent-soft)]";
 return <main className="mx-auto max-w-6xl space-y-5 px-4 py-7 sm:px-7"><div data-rsa-page-title="group"><Link href="/student" className="text-sm font-semibold text-[var(--rsa-link)]">← Área do aluno</Link><h1 className="mt-2 text-3xl font-bold tracking-tight">Meu desempenho</h1><p className="mt-1 text-sm text-[var(--rsa-muted)]">Acompanhe suas redações, simulados e prática de questões em um único lugar.</p></div>
 <nav aria-label="Seções do desempenho" className="flex flex-wrap gap-2">{tabs.map(([key,label])=><Link key={key} href={url(key)} aria-current={key===tab?"page":undefined} className={link+(key===tab?" rsa-action":"")}>{label}</Link>)}</nav>
 {tab!=="questoes"&&<div className="flex flex-wrap items-center gap-2 text-xs"><span className="font-semibold">Período dos gráficos e histórico:</span>{[["3","3 meses"],["6","6 meses"],["12","12 meses"],["all","Histórico recente"]].map(([key,label])=><Link key={key} href={url(tab,key)} aria-current={period===key?"true":undefined} className={link+(period===key?" rsa-action":"")}>{label}</Link>)}</div>}
 {(essays.error||sims.error||qb.error)&&<p role="alert" className="rounded-xl border border-amber-400/50 p-3 text-sm">Parte dos dados não pôde ser carregada. Os indicadores podem estar incompletos.</p>}
 {tab==="geral"&&<><div className="grid grid-cols-2 gap-3 lg:grid-cols-4"><AcademicMetric label="Última redação" points={written}/><AcademicMetric label="Último gabarito oficial" points={cards}/><AcademicMetric label="Último simulado ou lista digital" points={runs}/><div className={chartPanel}><p className="text-xs text-[var(--rsa-muted)]">Acertos no banco de questões · histórico</p><strong className="mt-2 block text-2xl">{stats&&stats.correct+stats.wrong>0?round(stats.correct/(stats.correct+stats.wrong)*100)+"%":"—"}</strong><p className="mt-2 text-xs text-[var(--rsa-muted)]">{stats?stats.total+" questões únicas":"Indisponível"}</p></div></div>
 <AcademicTrend series={series}/><div className="grid gap-3 md:grid-cols-2"><AcademicBreakdown title="Competências da última redação" groups={essays.competencies} description="Última avaliação com nota registrada, independentemente do período."/><AcademicBreakdown title="Disciplinas do último diagnóstico" groups={sims.discipline} description={sims.diagnosticTitle||"Questões válidas da última prova analisada, independentemente do período."}/></div>
 <div className="flex flex-wrap gap-2"><Link href="/student/redacoes" className={link}>Enviar redação</Link><Link href="/student/acompanhamento" className={link}>Conferir gabarito</Link><Link href="/student/questoes" className={link}>Resolver questões</Link>{access.mentorship&&<Link href="/student/mentoria" className={link}>Metas da mentoria</Link>}</div></>}
 {tab==="redacoes"&&<><AcademicTrend title="Evolução das redações" series={[series[0]]} description="Percentual da nota máxima de cada modelo de correção registrado; modelos distintos não são diretamente equivalentes."/><AcademicBreakdown title="Competências da última redação" groups={essays.competencies} description="Notas por critério da avaliação mais recente, sem misturar modelos."/><ResultTimeline title="Redações e monitorias publicadas" points={written}/><Link className={link+" inline-block"} href="/student/historico#redacoes">Abrir histórico completo de redações</Link></>}
 {tab==="simulados"&&<><AcademicTrend title="Evolução em simulados" series={series.slice(1)} description="Acertos brutos / questões objetivas válidas, com brancos no denominador. Não é TRI nem ajuste de dificuldade. Gabaritos e diagnósticos do monitor ficam separados para evitar dupla contagem."/><div className="grid gap-3 md:grid-cols-2"><AcademicBreakdown title="Desempenho por disciplina" groups={sims.discipline} description={sims.diagnosticTitle||"Último diagnóstico disponível (todos os períodos)."}/><AcademicBreakdown title="Assuntos e subassuntos a revisar" groups={sims.topics} description="Último diagnóstico disponível, ordenado por percentual de acertos; considere a quantidade de questões." /></div><ResultTimeline title="Conferências, simulados e diagnósticos" points={[...cards,...runs,...meetings]}/><Link className={link+" inline-block"} href="/student/acompanhamento">Abrir acompanhamento de simulados</Link></>}
 {tab==="questoes"&&(stats?<><p className="text-xs text-[var(--rsa-muted)]">Indicadores acumulados do banco de questões · última resposta válida de cada questão.</p><QuestionStats data={stats}/></>:<p className={chartPanel}>Não foi possível carregar o banco de questões.</p>)}
 <p className="text-xs text-[var(--rsa-muted)]">Histórico carregado: até 100 correções escritas e 100 por vídeo, 60 conferências, 60 diagnósticos e até 50 simulados/listas digitais mais recentes. Os gráficos mostram até 12 meses; meses sem registros não são zero.</p></main>;
}
