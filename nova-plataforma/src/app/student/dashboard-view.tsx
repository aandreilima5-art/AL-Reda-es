import EssayStreakCard from "@/components/essay-streak-card";
import type {EssayStreak} from "@/lib/essay-streak";
import InstallApp from "@/components/pwa-install";
import {BrandImage} from "@/components/design-provider";
import {APPLICATION_BRANDS} from "@/lib/application-brand";
import Link from "next/link";
import MonitoringCriterionResults from "@/components/pedagogy/monitoring-criterion-results";
import {ArrowRight,Bell,BookOpen,CalendarClock,ClipboardCheck,FilePenLine,GraduationCap,MessagesSquare,WalletCards,ChevronRight,Check,LibraryBig,BarChart3} from "lucide-react";
import EssayThemeDownloads from "@/components/essay-theme-downloads";
import DashboardQuestionCard from "./dashboard-question-card";
import WeekSummary from "./calendario/week-summary";
import {updateStudentGoalStatus} from "./mentoria/actions";
import {AcademicTrend} from "@/components/analytics/academic-performance";
import type {Series} from "@/lib/academic-performance";
import type {CalendarData} from "@/lib/student-calendar/types";

type Correction={source?:"monitoring"|"correction";score_max?:number|string|null;rubric_snapshot?:{title?:string;max_score?:number|string};criterion_scores?:{criterion_id:string;title:string;score:number|string|null;max_score:number|string;feedback?:string|null}[];href?:string;improvements?:string|null;next_steps?:string|null;score:number|string|null;general_feedback:string|null;completed_at:string|null;essays:{title?:string}|{title?:string}[]|null};
type Simulation={score:number|string|null;monitor_feedback:string|null;created_at:string};
type Goal={id:string;title:string;description?:string|null;due_date?:string|null;status:string};
type Post={id:string;title:string;body:string;pinned:boolean};
type Materials={prompt_id:string;support_pdf_name:string|null;answer_sheet_pdf_name:string|null};
type Course={id:string;courseId:string;title:string;description:string|null;coverUrl:string|null;startsAt:string};
export type StudentDashboardProps={
 essayStreak?:EssayStreak|null;name:string;unreadNotifications:number|null;canAccessMentorship:boolean;monitorAccess:boolean;
 essay:Correction|null;simulation:Simulation|null;goals:Goal[];performance?:Series[];performanceError?:boolean;
 weeklyTopic:Post|null;materials?:Materials|null;announcements:Post[];dashboardError:boolean;
 courses:Course[];coursesError:string|null;
 calendar:CalendarData;today:string;
 subjects:{id:string;name:string}[];subjectsError:boolean;pendingQuestions:number|null;answeredQuestions:number|null;
};
const date=(value:string)=>new Date(value).toLocaleDateString("pt-BR",{timeZone:"America/Recife"});
const sectionTitle="text-lg font-bold tracking-tight sm:text-xl";
const performanceCard="rsa-student-performance-card flex min-w-0 flex-col rounded-2xl border p-4 sm:p-5";
const detailsLink="rsa-dashboard-performance-link mt-auto inline-flex items-center gap-1 pt-4 text-xs font-semibold hover:underline";
function Score({score,max=1000}:{score:number|string|null;max?:number|string|null}){
 const scoreValue=Number(score),maxValue=Number(max);const pct=score!==null&&score!==undefined&&Number.isFinite(scoreValue)&&maxValue>0?Math.min(100,Math.max(0,Math.round(scoreValue/maxValue*100))):null;
 return <div><div className="mt-3 flex items-baseline gap-2"><span className="text-4xl font-black tracking-tight tabular-nums sm:text-5xl text-white">{score??"—"}</span>{score!==null&&score!==undefined&&<span className="text-xs font-semibold">/ {max??1000}</span>}</div>{pct!==null&&<div className="mt-3"><div className="h-2 overflow-hidden rounded-full bg-white/20"><div className="h-full rounded-full bg-white/85" style={{width:pct+"%"}}/></div><p className="mt-1 text-xs font-semibold">{pct}% da nota máxima</p></div>}</div>;
}
function GoalRow({goal}:{goal:Goal}){
 const completed=goal.status==="completed";
 const status=completed?"Concluída":goal.status==="not_completed"?"Não cumprida":goal.status==="in_progress"?"Em andamento":"Pendente";
 return <li className="flex min-w-0 items-start gap-2 border-t border-white/10 py-2.5">
  <form action={updateStudentGoalStatus} className="shrink-0"><input type="hidden" name="goal_id" value={goal.id}/><input type="hidden" name="status" value={completed?"pending":"completed"}/><button type="submit" aria-label={completed?"Reabrir meta":"Marcar meta como concluída"} className={"rsa-dashboard-goal-check flex h-6 w-6 items-center justify-center rounded-md border "+(completed?"rsa-dashboard-goal-done":"")}>{completed&&<Check size={15}/>}</button></form>
  <div className="min-w-0 flex-1"><p className={"break-words text-sm font-semibold "+(completed?"line-through opacity-80":"text-white")}>{goal.title}</p>
   {goal.description&&<details className="mt-1 text-xs"><summary className="cursor-pointer font-medium">Orientações</summary><p className="mt-1 whitespace-pre-wrap break-words leading-5">{goal.description}</p></details>}
   <p className="mt-1 text-[11px]">{status}{goal.due_date?" · Prazo: "+date(goal.due_date+"T12:00:00-03:00"):""}</p>
  </div>
 </li>;
}
function Feedback({label,body}:{label:string;body:string|null}){
 if(!body)return null;
 return <details className="mt-3 min-w-0 border-t border-white/10 pt-2.5 text-xs"><summary className="cursor-pointer font-semibold">{label}</summary><p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6">{body}</p></details>;
}

export default function StudentDashboardView(props:StudentDashboardProps){
 const {name,unreadNotifications,canAccessMentorship,monitorAccess,essay,simulation,goals,weeklyTopic,materials,announcements,dashboardError,courses,coursesError,calendar,today,subjects,subjectsError,pendingQuestions,answeredQuestions}=props;
 const shortcuts=[
  {label:"Minhas redações",href:"/student/redacoes",icon:FilePenLine,primary:true},
  {label:"Desempenho",href:"/student/desempenho",icon:BarChart3},
  ...(canAccessMentorship?[{label:"Minha mentoria",href:"/student/mentoria",icon:GraduationCap}]:[]),
  {label:"Monitoria interativa",href:"/student/monitoria-interativa",icon:MessagesSquare},
  {label:"Simulados",href:"/student/acompanhamento",icon:ClipboardCheck},
  {label:"Monitoria de redação",href:"/student/monitoria",icon:CalendarClock},
  {label:"Aulas particulares",href:"/student/aulas",icon:BookOpen},
  {label:"Planos e créditos",href:"/planos",icon:WalletCards},
  ...(monitorAccess?[{label:"Painel do monitor de simulados",href:"/acompanhamento-monitor",icon:ClipboardCheck}]:[])
 ];
 const essayTitle=Array.isArray(essay?.essays)?essay.essays[0]?.title:essay?.essays?.title;
 return <main className="rsa-student-dashboard min-h-screen">
  <header className="border-b"><div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-4 py-4 sm:px-7"><Link href="/student" className="flex min-w-0 items-center gap-2"><BrandImage brand="mentoria" alt={APPLICATION_BRANDS.mentoria.name} className="h-8 w-8 shrink-0 rounded-lg object-contain"/><span className="truncate text-sm font-semibold">Área do aluno</span></Link><Link href="/student/notificacoes" className="rsa-dashboard-notifications inline-flex shrink-0 items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold" aria-label={`Notificações${unreadNotifications?" ("+unreadNotifications+" não lidas)":""}`}><Bell size={17}/><span className="hidden sm:inline">Notificações</span>{(unreadNotifications||0)>0&&<span className="rsa-dashboard-badge rounded-full px-1.5 py-0.5 text-[10px] font-bold">{unreadNotifications}</span>}</Link></div></header>
  <div className="mx-auto max-w-7xl space-y-7 px-4 pb-10 pt-6 sm:px-7 sm:pt-8">
   <div className={props.essayStreak?"grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(112px,38%)] items-stretch gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(220px,270px)] sm:gap-3":"block"}>
    <div data-rsa-page-title="group" className="flex min-w-0 flex-col justify-center gap-2">
     <div className="min-w-0"><h1 className="break-words text-2xl font-bold tracking-tight sm:text-3xl">Olá, {name}.</h1><p className="rsa-dashboard-muted mt-1 text-sm">Acompanhe seus estudos e continue de onde parou.</p></div>
     <span className="rsa-dashboard-muted text-xs capitalize sm:text-sm">{new Date(today+"T12:00:00-03:00").toLocaleDateString("pt-BR",{weekday:"long",day:"numeric",month:"long",timeZone:"America/Recife"})}</span>
    </div>
    <EssayStreakCard data={props.essayStreak||null} compact linked/>
   </div>
   <InstallApp/>
   <section aria-labelledby="student-quick-access"><h2 id="student-quick-access" className={sectionTitle+" mb-3"}>Acesso rápido</h2>
    <div className={"grid grid-cols-2 gap-2.5 sm:grid-cols-3 "+(shortcuts.length>6?"xl:grid-cols-4":"xl:grid-cols-3")}>
     {shortcuts.map(({label,href,icon:Icon,primary})=><Link key={href} href={href} prefetch={false} className={"rsa-dashboard-shortcut flex min-w-0 items-center gap-2 rounded-xl border p-3 text-sm font-semibold sm:gap-3 "+(primary?"rsa-dashboard-shortcut-primary":"")}><span className="rsa-dashboard-icon flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"><Icon size={19}/></span><span className="min-w-0 flex-1 break-words leading-snug">{label}</span><ChevronRight size={15} className="hidden shrink-0 opacity-60 sm:block"/></Link>)}
    </div>
   </section>
   <section aria-labelledby="student-performance"><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 id="student-performance" className={sectionTitle}>Meu desempenho</h2><Link href="/student/desempenho" className="rsa-dashboard-link inline-flex items-center gap-1 text-sm font-semibold">Ver análise completa <ArrowRight size={15}/></Link></div>
    {props.performanceError&&<p className="mb-2 text-xs text-[var(--rsa-muted)]">Parte dos indicadores recentes está indisponível.</p>}
    {!!props.performance?.length&&<div className="mb-3"><AcademicTrend title="Minha evolução recente" series={props.performance} compact/></div>}
    <div className={"grid items-stretch gap-3 md:grid-cols-2 "+(canAccessMentorship?"xl:grid-cols-3":"")}>
     <article className={performanceCard+" rsa-student-essay-card"}>
      <div className="flex items-center justify-between gap-2"><h3 className="text-sm font-semibold">Última redação corrigida</h3><FilePenLine size={19} className="shrink-0 opacity-75"/></div>
      {essay?<><Score score={essay.score} max={essay.score_max??essay.rubric_snapshot?.max_score??1000}/><p className="mt-1 min-w-0 break-words text-sm font-semibold">{essayTitle||"Redação"}</p><p className="mt-1 text-xs font-semibold">{essay.source==="monitoring"?"Monitoria de redação":"Correção de redação"}{essay.rubric_snapshot?.title?" · "+essay.rubric_snapshot.title:""}</p>{essay.completed_at&&<p className="mt-1 text-xs">Corrigida em {date(essay.completed_at)}</p>}{essay.source==="monitoring"?<div className="mt-3 space-y-2 border-t border-white/10 pt-3 text-sm">{essay.general_feedback&&<p className="whitespace-pre-wrap break-words">{essay.general_feedback}</p>}{essay.improvements&&<p className="whitespace-pre-wrap break-words"><strong>Pontos de melhoria: </strong>{essay.improvements}</p>}{essay.next_steps&&<p className="whitespace-pre-wrap break-words"><strong>Orientações: </strong>{essay.next_steps}</p>}</div>:<Feedback label="Ver devolutiva do corretor" body={essay.general_feedback}/>}</>:<p className="mt-4 text-sm leading-6">Sua primeira correção aparecerá aqui.</p>}
      {essay?.source==="monitoring"&&!!essay.criterion_scores?.length&&<details className="mt-3 border-t border-white/10 pt-3"><summary className="cursor-pointer text-sm font-semibold">Notas e devolutivas por competência</summary><MonitoringCriterionResults rubric={essay.rubric_snapshot} criteria={essay.criterion_scores}/></details>}
      {essay?.href&&<Link href={essay.href} className="mt-3 inline-flex text-xs font-semibold underline">Ver devolutiva completa</Link>}
      <Link href="/student/historico#redacoes" className={detailsLink}>Ver histórico de redações <ArrowRight size={14}/></Link>
     </article>
     <article className={performanceCard+" rsa-student-simulado-card"}>
      <div className="flex items-center justify-between gap-2"><h3 className="text-sm font-semibold">Último simulado corrigido</h3><ClipboardCheck size={19} className="shrink-0 opacity-75"/></div>
      {simulation?<><Score score={simulation.score}/><p className="mt-1 text-xs">{simulation.score===null?"Nota ainda não registrada · ":""}{date(simulation.created_at)}</p><Feedback label="Ver devolutiva do monitor" body={simulation.monitor_feedback}/></>:<p className="mt-4 text-sm leading-6">Quando houver uma correção de simulado, ela aparecerá aqui.</p>}
      <Link href="/student/acompanhamento" className={detailsLink}>Ver acompanhamento <ArrowRight size={14}/></Link>
     </article>
     {canAccessMentorship&&<article className={performanceCard+" rsa-student-goals-card md:col-span-2 xl:col-span-1"}>
      <div className="flex items-center justify-between gap-2"><h3 className="text-sm font-semibold">Metas da mentoria</h3><GraduationCap size={19} className="shrink-0 opacity-75"/></div>
      {goals.length?<><p className="mt-3 text-xs font-semibold">{goals.filter(g=>g.status==="completed").length} de {goals.length} metas recentes concluídas</p><ul className="mt-2">{goals.map(goal=><GoalRow key={goal.id} goal={goal}/>)}</ul></>:<p className="mt-4 text-sm leading-6">As metas definidas pelo mentor aparecerão aqui.</p>}
      <Link href="/student/mentoria" className={detailsLink}>Acompanhar mentoria <ArrowRight size={14}/></Link>
     </article>}
    </div>
   </section>
   {dashboardError&&<p role="alert" className="rounded-xl border border-red-400/35 bg-red-500/10 p-3 text-sm">Não foi possível carregar os avisos e o tema da semana.</p>}
   {(weeklyTopic||announcements.length>0)&&<div className={"grid items-start gap-3 "+(weeklyTopic&&announcements.length?"xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]":"")}>
    {weeklyTopic&&<section className="rsa-dashboard-surface min-w-0 rounded-2xl border p-4 sm:p-5"><div className="flex items-center gap-2"><span className="rsa-dashboard-icon flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"><FilePenLine size={19}/></span><h2 className={sectionTitle}>Tema da semana</h2></div><h3 className="mt-3 break-words text-base font-bold sm:text-lg">{weeklyTopic.title}</h3>{weeklyTopic.body.length>220?<details className="mt-2 text-sm"><summary className="rsa-dashboard-link cursor-pointer font-semibold">Ler proposta</summary><p className="rsa-dashboard-muted mt-2 whitespace-pre-wrap break-words leading-6">{weeklyTopic.body}</p></details>:<p className="rsa-dashboard-muted mt-2 whitespace-pre-wrap break-words text-sm leading-6">{weeklyTopic.body}</p>}{materials&&<EssayThemeDownloads themeId={materials.prompt_id} supportName={materials.support_pdf_name} sheetName={materials.answer_sheet_pdf_name}/>}<Link href="/student/redacoes" className="rsa-dashboard-link mt-3 inline-flex items-center gap-1 text-xs font-semibold">Enviar redação <ArrowRight size={14}/></Link></section>}
    {announcements.length>0&&<section className="rsa-dashboard-surface min-w-0 rounded-2xl border p-4 sm:p-5"><div className="flex items-center justify-between gap-3"><h2 className={sectionTitle}>Quadro de avisos</h2><span className="rsa-dashboard-muted text-xs">{announcements.length} comunicado(s)</span></div><div className="mt-3 space-y-2">{announcements.map(post=><details key={post.id} className="rsa-dashboard-stat rounded-lg px-3 py-2.5" open={announcements.length===1&&post.body.length<=180?true:undefined}><summary className="cursor-pointer break-words text-sm font-semibold">{post.pinned&&<span className="rsa-dashboard-badge mr-2 rounded-full px-2 py-0.5 text-[10px]">Importante</span>}{post.title}</summary><p className="rsa-dashboard-muted mt-2 whitespace-pre-wrap break-words text-sm leading-6">{post.body}</p></details>)}</div></section>}
   </div>}
   <section aria-labelledby="student-courses"><div className="mb-3 flex items-center justify-between gap-2"><h2 id="student-courses" className={sectionTitle}>Meus cursos</h2><span className="rsa-dashboard-muted text-xs">{courses.length} {courses.length===1?"curso ativo":"cursos ativos"}</span></div>
    {coursesError?<p role="alert" className="rounded-xl border border-red-400/35 bg-red-500/10 p-4 text-sm">Não foi possível carregar suas matrículas: {coursesError}</p>:courses.length===0?<div className="rsa-dashboard-surface rounded-2xl border p-5"><div className="flex items-start gap-3"><span className="rsa-dashboard-icon flex h-10 w-10 shrink-0 items-center justify-center rounded-lg"><LibraryBig size={21}/></span><div><h3 className="text-sm font-semibold">Você ainda não possui cursos ativos</h3><p className="rsa-dashboard-muted mt-1 text-xs">Quando sua matrícula for liberada, o curso aparecerá aqui.</p></div></div></div>:<div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{courses.map(course=><article key={course.id} className="rsa-dashboard-surface group flex min-w-0 flex-col overflow-hidden rounded-2xl border">
     <div className="rsa-dashboard-course-cover relative flex h-32 items-center justify-center overflow-hidden">{course.coverUrl?<img src={course.coverUrl} alt={`Capa de ${course.title}`} className="h-full w-full object-cover"/>:<BookOpen size={40} className="opacity-65"/>}</div>
     <div className="flex flex-1 flex-col p-4"><h3 className="break-words text-base font-bold">{course.title}</h3>{course.description&&<p className="rsa-dashboard-muted mt-1 line-clamp-2 text-sm leading-5">{course.description}</p>}<div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-4"><span className="rsa-dashboard-muted text-xs">Acesso desde {date(course.startsAt)}</span><Link href={`/student/cursos/${course.courseId}`} prefetch={false} className="rsa-dashboard-primary inline-flex items-center gap-1 rounded-lg px-3 py-2 text-xs font-bold">Entrar <ArrowRight size={14}/></Link></div></div>
    </article>)}</div>}
   </section>
   <div className="grid min-w-0 items-start gap-3 md:grid-cols-[minmax(0,1fr)_minmax(240px,268px)] xl:grid-cols-[minmax(0,1fr)_minmax(268px,300px)]">
    <div className="min-w-0 [&>.rsa-student-calendar]:mt-0"><WeekSummary data={calendar} today={today}/></div>
    <DashboardQuestionCard subjects={subjects} pending={pendingQuestions} answered={answeredQuestions} subjectsError={subjectsError}/>
   </div>
  </div>
 </main>;
}
