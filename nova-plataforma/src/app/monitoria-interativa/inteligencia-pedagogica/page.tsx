import Link from "next/link";
import {redirect} from "next/navigation";
import {createSupabaseServerClient,getRequestUser} from "@/lib/supabase/server";
import {QuestionStatsTable} from "@/components/question-bank/stats";
import {type Group,type Subject,panel,field,action,secondary} from "@/lib/question-bank/types";
import {MONITORIA_AREAS} from "@/lib/monitoria/areas";

type Intelligence={
 subjects:Subject[];
 totals:{attempted:number;correct:number;wrong:number;students:number;doubts:number;collective_alerts:number};
 groups:Group[];
 alerts:{question_id:string;subject:string;topic:string|null;subtopic:string|null;students:number;correct:number;wrong:number;accuracy:number}[];
 doubts:{subject_id:string;subject:string;topic:string;topic_key:string;question_count:number;pending_count:number;student_count:number}[];
};
const fmt=(n:number)=>Number(n).toLocaleString("pt-BR");
export default async function MonitorIntelligence({searchParams}:{searchParams:Promise<{subject?:string;period?:string}>}){
 const user=await getRequestUser();if(!user)redirect("/login");
 const s=await createSupabaseServerClient();
 const {data:monitor}=await s.from("interactive_monitor_profiles").select("is_enabled").eq("profile_id",user.id).maybeSingle();
 if(!monitor?.is_enabled)redirect("/monitoria-interativa");
 const params=await searchParams;
 const requestedDays=Number(params.period||90),days=[30,90,180,365].includes(requestedDays)?requestedDays:90;
 const subject=params.subject&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(params.subject)?params.subject:null;
 const {data,error}=await s.rpc("qb_monitor_intelligence",{p_subject:subject,p_days:days});
 const stats=data as Intelligence|null;
 const totals=stats?.totals;
 const accuracy=totals?.attempted?Math.round(totals.correct/totals.attempted*100):null;
 const areas=MONITORIA_AREAS.filter(a=>stats?.subjects.some(d=>d.monitoring_area===a.id));
 return <main className="min-h-screen px-4 py-7 sm:px-8"><div className="mx-auto max-w-6xl space-y-5">
  <Link href="/monitoria-interativa" className="text-sm font-medium text-[var(--rsa-link)]">← Área do monitor</Link>
  <header data-rsa-page-title="group"><div className="flex flex-wrap items-center justify-between gap-3"><h1 className="mt-2 text-3xl font-bold">Inteligência pedagógica</h1><Link href="/profissional/questoes?tab=relatos" className={secondary}>Erros reportados</Link></div><p className="mt-2 text-sm text-[var(--rsa-muted)]">{areas.map(a=>a.label).join(" · ")||"Minhas disciplinas"}. Desempenho no banco e dúvidas dos alunos.</p></header>
  {error||!stats?<section role="alert" className={panel}><h2 className="font-semibold">Não foi possível carregar os indicadores</h2><p className="mt-2 text-sm text-[var(--rsa-muted)]">{error?.message.includes("não autorizada")?"Disciplina não autorizada para seu perfil.":"Confira se a atualização do banco de dados foi aplicada ou tente novamente."}</p><Link className={secondary+" mt-3 inline-block"} href="/monitoria-interativa/inteligencia-pedagogica">Limpar filtros</Link></section>:!stats.subjects.length?<section className={panel}><h2 className="font-semibold">Nenhuma disciplina vinculada</h2><p className="mt-2 text-sm text-[var(--rsa-muted)]">A administração precisa atribuir suas disciplinas em Gestão de monitores.</p></section>:<>
   <form className={panel+" grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"} method="get"><label className="text-sm font-medium">Disciplina<select name="subject" className={field+" mt-1"} defaultValue={subject||""}><option value="">Todas as minhas disciplinas</option>{stats.subjects.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label><label className="text-sm font-medium">Período das dúvidas<select name="period" className={field+" mt-1"} defaultValue={days}>{[30,90,180,365].map(n=><option key={n} value={n}>Últimos {n} dias</option>)}</select></label><button className={action}>Filtrar</button></form>
   <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
    {[["Alunos participantes",fmt(stats.totals.students)],["Acertos",fmt(stats.totals.correct)],["Erros",fmt(stats.totals.wrong)],["Aproveitamento",accuracy===null?"—":accuracy+"%"]].map(([label,value])=><section className={panel} key={label}><p className="text-xs text-[var(--rsa-muted)]">{label}</p><p className="mt-2 text-2xl font-bold tabular-nums">{value}</p></section>)}
   </div>
   <section className={panel+" space-y-3"}><div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-bold text-lg">Dificuldades coletivas</h2><p className="text-sm text-[var(--rsa-muted)]">{fmt(stats.totals.collective_alerts)} questão(ões) atingiram os critérios de reforço coletivo.</p></div><Link href="/profissional/questoes?tab=diagnosticos&mode=collective" className={secondary}>Ver alertas das minhas disciplinas</Link></div>
    {!stats.alerts.length?<p className="text-sm text-[var(--rsa-muted)]">Ainda não há amostra suficiente de erros para indicar reforço coletivo.</p>:<div className="divide-y divide-[var(--rsa-line)]">{stats.alerts.map(a=><Link key={a.question_id} href={"/profissional/questoes?tab=diagnosticos&question="+a.question_id} className="flex flex-wrap items-center justify-between gap-2 py-3 hover:text-[var(--rsa-link)]"><div><p className="text-xs text-[var(--rsa-muted)]">{a.subject}</p><strong className="text-sm">{a.topic||"Sem assunto"}{a.subtopic?" · "+a.subtopic:""}</strong></div><div className="text-sm"><span className="text-[var(--rsa-danger)] font-bold">{fmt(a.wrong)} erros</span> · {fmt(a.students)} alunos · {a.accuracy}% acertos</div></Link>)}</div>}
    <p className="text-xs text-[var(--rsa-muted)]">Considere o tamanho da amostra e confira enunciado, gabarito e dificuldade antes de decidir uma revisão em grupo.</p>
   </section>
   <section className={panel+" space-y-3"}><h2 className="font-bold text-lg">Assuntos e subassuntos com mais erros</h2><p className="text-xs text-[var(--rsa-muted)]">Histórico do banco e dos simulados realizados nele: primeira resposta objetiva válida por aluno e questão, sem anuladas, discursivas ou questões em branco. Mostra até 100 grupos.</p><QuestionStatsTable groups={stats.groups} collective/></section>
   <section className={panel+" space-y-3"}><div className="flex flex-wrap justify-between items-center gap-2"><div><h2 className="font-bold text-lg">Assuntos com mais dúvidas</h2><p className="text-xs text-[var(--rsa-muted)]">{fmt(stats.totals.doubts)} dúvidas nos últimos {days} dias · até 12 assuntos mais frequentes</p></div><Link className={secondary} href="/monitoria-interativa#minhas-duvidas">Abrir minha fila</Link></div>
   {!stats.doubts.length?<p className="text-sm text-[var(--rsa-muted)]">Nenhuma dúvida registrada no período.</p>:stats.doubts.map(d=><article key={d.subject_id+":"+d.topic_key} className="border-t border-[var(--rsa-line)] pt-3"><div className="flex items-start justify-between gap-3"><div><p className="text-xs text-[var(--rsa-muted)]">{d.subject}</p><h3 className="font-semibold text-sm">{d.topic}</h3></div><div className="text-right text-sm"><strong>{fmt(d.question_count)} dúvidas</strong><p className="text-xs text-[var(--rsa-muted)]">{fmt(d.pending_count)} pendentes · {fmt(d.student_count)} alunos</p></div></div><div className="mt-2 h-2 rounded-full bg-[var(--rsa-surface-3)] overflow-hidden"><div className="h-full bg-[var(--rsa-action)] rounded-full" style={{width:d.question_count/Math.max(1,stats.doubts[0].question_count)*100+"%"}}/></div></article>)}
   <p className="text-xs text-[var(--rsa-muted)]">O assunto das dúvidas é informado pelo aluno. Frequência de dúvidas é um sinal para orientar conteúdos, não uma nota de desempenho.</p></section>
  </>}
 </div></main>;
}

