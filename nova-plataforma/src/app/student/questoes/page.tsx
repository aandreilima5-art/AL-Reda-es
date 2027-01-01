import Link from "next/link";
import ExamDownloads from "@/components/question-bank/exam-downloads";
import {questionClient,attachImages} from "@/lib/question-bank/server";
import {PracticeQuestion,StartExamButton} from "@/components/question-bank/practice";
import QuestionFilterForm from "@/components/question-bank/filter-form";
import {parseQuestionFilters,validFilters} from "@/lib/question-bank/filter-options";
import ActivityHeatmap from "@/components/question-bank/activity-heatmap";
import {recifeToday} from "@/lib/question-bank/heatmap";
import QuestionStats from "@/components/question-bank/stats";
import {type Question,type Filters,type Exam,type Stats,type FilterOptionRow,panel,secondary} from "@/lib/question-bank/types";

export const dynamic="force-dynamic";
const tabs=[["resolver","Resolver questões"],["erros","Caderno de erros"],["favoritas","Favoritas"],["simulados","Simulados"],["provas","Provas anteriores"],["listas","Minhas listas"],["desempenho","Desempenho"]];
type Query=Filters&{tab?:string;page?:string};
export default async function QuestionBankPage({searchParams}:{searchParams:Promise<Query>}){
 const q=await searchParams;
 const {s,catalog}=await questionClient();
 const tab=tabs.some(t=>t[0]===q.tab)?q.tab!:"resolver";
 const mode=tab==="erros"?"wrong":tab==="favoritas"?"favorite":(["new","correct","all"].includes(q.mode||"")?q.mode:"all");
 const page=Math.min(100000,Math.max(1,Math.floor(Number(q.page)||1)));
 const practicing=["resolver","erros","favoritas"].includes(tab);
 const facets=practicing?await s.rpc("qb_question_filter_options",{p_staff:false}):{data:[],error:null};
 const filterRows=(facets.data||[]) as FilterOptionRow[];
 const filters=facets.error?parseQuestionFilters(q):validFilters(filterRows,parseQuestionFilters(q));
 const examTab=["simulados","provas","listas"].includes(tab);
 const {data:raw,error:practiceError}=practicing?await s.rpc("qb_questions_page",{p_filters:{...filters,mode},p_offset:(page-1)*20}):{data:[],error:null};
 const questions=await attachImages(s,((raw||[]) as Question[]).slice(0,20));
 const {data:examRows,error:examError}=examTab?await s.rpc("qb_list_exams"):{data:[],error:null};
 const exams=((examRows||[]) as Exam[]).filter(e=>e.kind===(tab==="simulados"?"official":tab==="provas"?"previous":"assignment"));
 const {data:stats,error:statsError}=tab==="desempenho"?await s.rpc("qb_stats"):{data:null,error:null};
 const pageLink=(p:number)=>"/student/questoes?"+new URLSearchParams({...filters,mode:mode||"all",tab,page:String(p)}).toString();
 return <main className="min-h-screen bg-[var(--rsa-bg)] text-[var(--rsa-text)]"><div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 space-y-5">
  <header data-rsa-page-title="group" className="flex flex-wrap items-start justify-between gap-3"><div><h1 className="text-3xl font-bold tracking-tight">Banco de questões</h1><p className="mt-2 text-sm text-[var(--rsa-muted)]">Pratique, revise seus erros e acompanhe sua evolução. Disponível a todos os alunos, sem consumir créditos.</p></div>{catalog.staff&&<Link className={secondary} href="/profissional/questoes">Gerenciar questões</Link>}</header>
  <nav aria-label="Banco de questões" className="flex gap-1 overflow-x-auto border-b border-[var(--rsa-line)] pb-2">{tabs.map(([key,name])=><Link key={key} href={"/student/questoes?tab="+key} aria-current={tab===key?"page":undefined} className={"shrink-0 rounded-lg px-3 py-2.5 text-sm font-semibold "+(tab===key?"rsa-action":"hover:bg-[var(--rsa-accent-soft)]")}>{name}</Link>)}</nav>
  {practicing&&<>
   <div className="flex flex-wrap items-start gap-3"><section className={panel+" min-w-0 flex-1 basis-[470px]"}><h2 className="font-semibold">Filtrar questões</h2><QuestionFilterForm key={JSON.stringify([filters,tab,mode])} rows={filterRows} initial={filters} root="/student/questoes" tab={tab} mode={mode} compact error={!!facets.error}/>
   {tab==="resolver"&&questions.length>0&&mode==="all"&&<div className="mt-4 border-t border-[var(--rsa-line)] pt-4"><p className="mb-2 text-sm font-medium">Simulado personalizado com os filtros aplicados</p><StartExamButton custom filters={filters}/><p className="mt-2 text-xs text-[var(--rsa-muted)]">Até a quantidade selecionada, conforme a disponibilidade do banco.</p></div>}</section><ActivityHeatmap initialToday={recifeToday()}/></div>
   {practiceError?<p role="alert" className={panel}>Não foi possível carregar as questões. Tente novamente.</p>:questions.length===0?<section className={panel}><h2 className="font-semibold">{tab==="erros"?"Nenhum erro para revisar":tab==="favoritas"?"Nenhuma questão favorita":"Nenhuma questão encontrada"}</h2><p className="mt-2 text-sm text-[var(--rsa-muted)]">{tab==="erros"?"As questões erradas aparecem aqui até você acertá-las.":tab==="favoritas"?"Use o marcador das questões para revisá-las depois.":"Altere os filtros ou aguarde novas questões aprovadas pela equipe."}</p></section>:questions.map((item,i)=><PracticeQuestion key={item.id} q={item} index={(page-1)*20+i+1}/>)}
   {(page>1||(raw||[]).length>20)&&<div className="flex items-center justify-between gap-2">{page>1?<Link className={secondary} href={pageLink(page-1)}>Anterior</Link>:<span/>}<span className="text-sm">Página {page}</span>{(raw||[]).length>20?<Link className={secondary} href={pageLink(page+1)}>Próxima</Link>:<span/>}</div>}
  </>}
  {examTab&&<><section className={panel}><h2 className="font-semibold">{tab==="simulados"?"Simulados da plataforma":tab==="provas"?"Provas e concursos anteriores":"Listas individuais"}</h2><p className="mt-1 text-sm text-[var(--rsa-muted)]">{tab==="listas"?"Listas atribuídas pelo seu mentor ou pela administração.":"Responda às questões e receba o resultado ao finalizar."}</p>{(tab==="simulados"||tab==="provas")&&<Link className="mt-3 inline-block text-sm font-semibold underline" href="/student/acompanhamento/conferir">Conferir gabarito de uma prova oficial</Link>} {tab==="simulados"&&<Link className="mt-3 ml-3 inline-block text-sm font-semibold underline" href="/student/questoes">Montar simulado personalizado</Link>}</section>
    {examError?<p role="alert" className={panel}>Não foi possível carregar as provas.</p>:!exams.length?<p className={panel+" text-sm"}>Nenhum item disponível nesta seção.</p>:exams.map(e=><article key={e.id} className={panel+" flex flex-wrap justify-between items-center gap-4"}><div><h3 className="font-semibold">{e.title}</h3><p className="mt-1 text-sm text-[var(--rsa-muted)]">{[e.question_count+" questões",e.board,e.exam_year,e.due_day?"Prazo: "+e.due_day.split("-").reverse().join("/"):null,e.completed_at?"Concluído":null].filter(Boolean).join(" · ")}</p></div><div className="flex flex-wrap items-start gap-2"><StartExamButton exam={e}/><ExamDownloads id={e.id} scope="exam"/></div></article>)}
    <Link className={secondary+" inline-block"} href="/student/questoes?tab=desempenho">Abrir histórico e continuar simulados</Link></>}
  {tab==="desempenho"&&(statsError||!stats?<p role="alert" className={panel}>Não foi possível carregar seu desempenho.</p>:<><Link href="/student/desempenho?tab=questoes" className={secondary+" inline-block"}>Abrir central de desempenho →</Link><QuestionStats data={stats as Stats}/></>)}
 </div></main>
}

