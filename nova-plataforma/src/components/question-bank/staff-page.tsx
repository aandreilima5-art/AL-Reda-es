import {OutcomeBar,RankedBars,chartPanel} from "@/components/analytics/performance";
import Link from "next/link";
import QuestionFilterForm from "./filter-form";
import {parseQuestionFilters,validFilters} from "@/lib/question-bank/filter-options";
import type {Filters,FilterOptionRow} from "@/lib/question-bank/types";
import ReportInbox,{type ReportRow} from "./report-inbox";
import QuestionDiagnostics from "./diagnostics";
import type {Diagnostic,DiagnosticConfig,GuidanceStudent} from "@/lib/question-bank/types";
import {redirect,notFound} from "next/navigation";
import {questionClient,attachImages} from "@/lib/question-bank/server";
import {QuestionEditor,ImportQuestions,ReviewControls,TopicForm,ExamBuilder,BulkQuestionReview} from "./forms";
import {type Draft,type Question,type Exam,action,secondary,panel,difficulties,kinds,answerLabel} from "@/lib/question-bank/types";
type Params=Filters&{tab?:string;status?:string;q?:string;page?:string;student?:string;mode?:string;question?:string;studentPage?:string};
const statusLabels:Record<string,string>={pending:"Pendente",published:"Publicada",rejected:"Devolvida",suspended:"Suspensa",archived:"Arquivada",all:"Todas"};
export default async function StaffQuestionBank({searchParams,adminRoute=false}:{searchParams:Promise<Params>;adminRoute?:boolean}){
 const p=await searchParams;const {s,user,catalog}=await questionClient(true);if(adminRoute&&!catalog.admin)redirect("/profissional/questoes");
 const monitor=catalog.admin?true:(await s.from("interactive_monitor_profiles").select("is_enabled").eq("profile_id",user.id).maybeSingle()).data?.is_enabled===true;
 const root=adminRoute?"/admin/questoes":"/profissional/questoes";
 const target=p.student&&/^[a-f0-9-]{36}$/i.test(p.student)?p.student:undefined;
 let studentName="";
 if(target){
  const {data:scopes}=await s.rpc("pedagogical_scopes",{target_student:target});
  if(!catalog.admin&&!(Array.isArray(scopes)&&scopes.includes("mentorship")))notFound();
  const {data:profile}=await s.rpc("get_pedagogical_profile",{target_student:target});if(!profile?.student)notFound();studentName=profile.student.name||"Aluno";
 }
 const tabs=[["questoes","Questões"],["nova","Cadastrar"],["importar","Importar"],["diagnosticos","Alertas pedagógicos"],...(monitor?[["relatos","Erros reportados"]]:[]),...(catalog.admin?[["incluidas","Provas incluídas"],["assuntos","Disciplinas e assuntos"]]:[]),...(catalog.admin||target?[["provas",target?"Listas direcionadas":"Provas e simulados"]]:[])];
 const current=target?"provas":tabs.some(t=>t[0]===p.tab)?p.tab!:"questoes";
 const status=Object.hasOwn(statusLabels,p.status||"")?p.status!:"all";
 const offset=Math.max(0,Math.min(100000,(Math.floor(Number(p.page)||1)-1)*30));
 const search=(p.q||"").slice(0,120);
 const link=(tab:string)=>root+"?tab="+tab+(target?"&student="+target:"");
 const facets=current==="questoes"?await s.rpc("qb_question_filter_options",{p_staff:true}):{data:[],error:null};
 const filterRows=(facets.data||[]) as FilterOptionRow[];
 const stock=new Map<string,number>(),disciplines=new Map<string,number>();for(const row of filterRows){stock.set(row.status,(stock.get(row.status)||0)+Number(row.question_count));disciplines.set(row.subject_name,(disciplines.get(row.subject_name)||0)+Number(row.question_count));}
 const filters=facets.error?parseQuestionFilters(p):validFilters(filterRows,parseQuestionFilters(p),status);
 const pageLink=(d:number)=>root+"?"+new URLSearchParams({...filters,tab:"questoes",status,page:String(offset/30+1+d)}).toString();
 const mode=["all","collective","individual","insufficient","good","unanswered"].includes(p.mode||"")?p.mode!:"all";
 const question=p.question&&/^[a-f0-9-]{36}$/i.test(p.question)?p.question:undefined;
 const diagPage=Math.min(3334,Math.max(1,Math.floor(Number(p.page)||1)));
 const studentPage=Math.min(1000,Math.max(1,Math.floor(Number(p.studentPage)||1)));
 const diagnostic=current==="diagnosticos"?await s.rpc("qb_question_diagnostics",{p_mode:mode,p_search:search,p_offset:(diagPage-1)*30,p_question:question||null}):{data:[],error:null};
 const config=current==="diagnosticos"?await s.rpc("qb_diagnostic_config"):{data:null,error:null};
 const roster=current==="diagnosticos"&&catalog.admin&&question?await s.rpc("qb_error_students",{p_question:question,p_offset:(studentPage-1)*50}):{data:[],error:null};
 const result=current==="questoes"?await s.rpc("qb_staff_questions_filtered",{p_status:status,p_filters:filters,p_offset:offset}):{data:[],error:null};
 const rows=await attachImages(s,(result.data||[]) as (Draft&{id:string})[]);
 const reportStatus=["open","closed","all"].includes(p.status||"")?p.status!:"open";
 const reports=current==="relatos"?await s.rpc("qb_report_inbox",{p_status:reportStatus,p_offset:offset}):{data:null,error:null};
 const reportRows=await attachImages(s,(reports.data?.rows||[]) as ReportRow[]);
 const inventory=current==="incluidas"&&catalog.admin?await s.rpc("qb_included_exams"):{data:[],error:null};
 const examRows=current==="provas"?await s.rpc("qb_list_exams",target?{p_student:target}:{}):{data:[],error:null};
 const published=current==="provas"?await s.rpc("qb_questions_page",{p_filters:{},p_offset:0}):{data:[],error:null};
 return <main className="min-h-screen px-4 py-8 sm:px-8"><div className="mx-auto max-w-6xl space-y-5">
  <div data-rsa-page-title="group" className="flex flex-wrap items-start justify-between gap-3"><div>{target&&<Link href={"/profissional/aluno/"+target} className="text-sm text-[var(--rsa-link)]">← Prontuário do aluno</Link>}<h1 className="mt-1 text-3xl font-bold">{target?"Listas de questões · "+studentName:"Banco de questões"}</h1><p className="mt-2 text-sm text-[var(--rsa-muted)]">{target?"Crie uma lista direcionada e acompanhe a realização.":"Cadastre, importe e revise questões para todos os alunos da plataforma."}</p></div><Link href="/student/questoes" className={secondary}>Abrir experiência do aluno</Link></div>
  {!target&&<nav className="flex flex-wrap gap-2" aria-label="Seções do banco">{tabs.map(([id,label])=><Link key={id} href={link(id)} aria-current={current===id?"page":undefined} className={current===id?action:secondary}>{label}</Link>)}</nav>}
  {!catalog.subjects.length&&<section className={panel}><h2 className="font-semibold">Cadastre disciplinas primeiro</h2><p className="mt-2 text-sm">O banco usa o mesmo catálogo de disciplinas da plataforma.</p>{catalog.admin&&<Link href="/admin/professores/disciplinas" className={action+" mt-3 inline-block"}>Gerenciar disciplinas</Link>}</section>}
  {current==="questoes"&&<>{!facets.error&&<div className="grid gap-3 lg:grid-cols-2"><section className={chartPanel}><h2 className="font-semibold">Acervo acessível</h2><p className="mb-3 text-xs text-[var(--rsa-muted)]">Todas as questões visíveis ao seu perfil, antes dos filtros.</p><OutcomeBar label="Questões por status" parts={[{label:"Publicadas",value:stock.get("published")||0,color:"success"},{label:"Pendentes",value:stock.get("pending")||0,color:"warn"},{label:"Devolvidas",value:stock.get("rejected")||0,color:"danger"},{label:"Suspensas",value:stock.get("suspended")||0,color:"muted"},{label:"Arquivadas",value:stock.get("archived")||0,color:"muted"}]}/></section><section className={chartPanel}><h2 className="mb-3 font-semibold">Volume por disciplina</h2><RankedBars rows={[...disciplines].sort((a,b)=>b[1]-a[1]).slice(0,8).map(([label,value])=>({label,value}))}/></section></div>}<section className={panel}><div className="flex items-center justify-between gap-2"><h2 className="font-semibold">Filtrar questões</h2><Link href={link("nova")} className={secondary}>+ Nova questão</Link></div><QuestionFilterForm key={JSON.stringify([filters,status])} rows={filterRows} initial={filters} root={root} tab="questoes" status={status} statusLabels={statusLabels} error={!!facets.error}/></section>
  {catalog.admin&&status==="pending"&&<BulkQuestionReview questions={rows.slice(0,30)}/>}
  {result.error?<p role="alert" className="text-sm text-[var(--rsa-danger)]">Não foi possível consultar as questões.</p>:!rows.length?<section className={panel}><p>Nenhuma questão neste filtro.</p><p className="mt-2 text-sm text-[var(--rsa-muted)]">Cadastre uma questão ou importe um lote para começar.</p></section>:<div className="space-y-3">{rows.slice(0,30).map(q=><details key={q.id} className={panel}><summary className="cursor-pointer list-none"><div className="flex justify-between gap-3 items-start"><div className="min-w-0"><p className="text-xs text-[var(--rsa-muted)]">{q.subject_name} · {q.topic_name||"A classificar"}{q.subtopic?" · "+q.subtopic:""} · {difficulties[q.difficulty]}</p><h3 className="mt-1 text-sm sm:text-base font-semibold line-clamp-2">{q.stem}</h3></div><span className="shrink-0 rounded-full border border-[var(--rsa-line)] px-2 py-1 text-xs">{statusLabels[q.status||"pending"]}</span></div></summary><div className="mt-4 space-y-3"><p className="whitespace-pre-wrap text-sm">{q.stem}</p>{q.image_url&&<img alt="Ilustração da questão" src={q.image_url} className="max-h-80 max-w-full rounded-lg object-contain"/>}{q.options.map((o,i)=><div key={i} className="rounded-lg border border-[var(--rsa-line)] p-2 text-sm">{q.kind==="true_false"?"":String.fromCharCode(65+i)+") "}{o}{i===q.correct_index&&<strong className="ml-2 text-[var(--rsa-success)]">✓ Gabarito</strong>}</div>)}<p className="text-sm">Tipo: {kinds[q.kind]} · {q.annulled?"Questão anulada":"Gabarito: "+answerLabel(q as Question,q.correct_index)}</p>{q.explanation&&<p className="whitespace-pre-wrap text-sm">Resolução: {q.explanation}</p>}<p className="text-xs text-[var(--rsa-muted)]">{q.source_reference} · {q.board||"Sem banca"} {q.exam_name} {q.exam_year||""}</p>{q.requires_image&&!q.media_path&&<p className="text-sm text-[var(--rsa-warn)]">Anexe a imagem antes de publicar.</p>}<ReviewControls q={q} admin={catalog.admin} canEdit={catalog.admin||q.author_id===user.id} catalog={catalog}/></div></details>)}</div>}
  <div className="flex items-center justify-between">{offset>0?<Link href={pageLink(-1)} className={secondary}>← Anterior</Link>:<span/>}<span className="text-xs text-[var(--rsa-muted)]">Página {offset/30+1}</span>{rows.length>30?<Link href={pageLink(1)} className={secondary}>Próxima →</Link>:<span/>}</div></>}
  {current==="incluidas"&&catalog.admin&&<IncludedExams rows={(inventory.data||[]) as IncludedExam[]} error={!!inventory.error}/>}
  {current==="relatos"&&<ReportInbox rows={reportRows} admin={catalog.admin} root={root} status={reportStatus} page={offset/30+1} total={Number(reports.data?.open_count||0)} error={!!reports.error}/>}
  {current==="diagnosticos"&&<QuestionDiagnostics rows={(diagnostic.data||[]) as Diagnostic[]} config={config.data as DiagnosticConfig|null} admin={catalog.admin} root={root} mode={mode} search={search} page={diagPage} question={question} error={!!(diagnostic.error||config.error)} students={(roster.data||[]) as GuidanceStudent[]} studentPage={studentPage} studentError={!!roster.error}/>}
  {current==="nova"&&<section className={panel}><h2 className="mb-4 font-semibold">Nova questão</h2><QuestionEditor catalog={catalog}/></section>}
  {current==="importar"&&<ImportQuestions catalog={catalog} aiEnabled={!!process.env.OPENAI_API_KEY}/>}
  {current==="assuntos"&&<><div className="flex justify-end"><Link href="/admin/professores/disciplinas" className={secondary}>Gerenciar catálogo de disciplinas</Link></div><TopicForm catalog={catalog}/><section className={panel}><h2 className="font-semibold mb-4">Classificação cadastrada</h2><div className="divide-y divide-[var(--rsa-line)]">{catalog.subjects.map(subject=><details className="py-3" key={subject.id}><summary className="cursor-pointer font-medium">{subject.name} · {catalog.topics.filter(t=>t.subject_id===subject.id).length} classificações</summary><div className="mt-2 flex flex-wrap gap-2">{catalog.topics.filter(t=>t.subject_id===subject.id).map(t=><span key={t.id} className="rounded-lg border border-[var(--rsa-line)] px-3 py-2 text-sm">{t.name}{t.subtopic?" · "+t.subtopic:""}</span>)}</div></details>)}</div></section></>}
  {current==="provas"&&<><ExamBuilder studentId={target} initial={(published.data||[]) as Question[]}/><section className={panel}><h2 className="font-semibold mb-3">{target?"Listas atribuídas":"Provas publicadas"}</h2>{examRows.error?<p>Não foi possível carregar as provas.</p>:!(examRows.data||[]).length?<p className="text-sm">Nenhuma prova publicada.</p>:(examRows.data as Exam[]).map(e=><div key={e.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--rsa-line)] py-3 text-sm"><div><strong>{e.title}</strong><p className="text-xs">{e.question_count} questões{e.due_day?" · até "+e.due_day.split("-").reverse().join("/"):""}</p></div>{target&&<span className={e.completed_at?"text-[var(--rsa-success)]":"text-[var(--rsa-muted)]"}>{e.completed_at?"Concluída":"Pendente"}</span>}</div>)}</section></>}
 </div></main>
}




type IncludedExam={board:string|null;exam_name:string;exam_year:number|null;day:string|null;booklet:string|null;exam_type:string|null;total:number;published:number;suspended:number};

function IncludedExams({rows,error}:{rows:IncludedExam[];error:boolean}){
 if(error)return <section className={panel}><p role="alert" className="text-sm text-[var(--rsa-danger)]">Não foi possível carregar as provas incluídas. Atualize a página para tentar novamente.</p></section>;
 const total=rows.reduce((n,r)=>n+r.total,0);
 const available=rows.reduce((n,r)=>n+r.published,0);
 const groups=new Map<string,IncludedExam[]>();
 for(const r of rows){const board=r.board?.trim()||"Banca não informada";const group=groups.get(board)||[];group.push(r);groups.set(board,group);}
 const number=(n:number)=>n.toLocaleString("pt-BR");
 return <div className="space-y-4">
  <section className={panel}>
   <h2 className="text-lg font-semibold">Provas já incluídas no banco de questões</h2>
   <p className="mt-1 text-sm text-[var(--rsa-muted)]">Atualizado automaticamente conforme as questões são cadastradas, importadas ou têm seu status alterado.</p>
   <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
    {[["Provas / cadernos",rows.length],["Questões cadastradas",total],["Questões publicadas",available]].map(([label,value])=><div key={label} className="rounded-xl border border-[var(--rsa-line)] p-3"><p className="text-xs text-[var(--rsa-muted)]">{label}</p><p className="mt-1 text-2xl font-bold tabular-nums">{number(Number(value))}</p></div>)}
   </div>
   <p className="mt-3 text-xs text-[var(--rsa-muted)]">As quantidades representam os registros do banco, incluindo versões de idiomas. Questões anuladas e arquivadas não são contabilizadas. O total não certifica que a prova está completa.</p>
  </section>
  {!!rows.length&&<section className={chartPanel}><h3 className="mb-3 font-semibold">Questões incluídas por banca</h3><RankedBars rows={[...groups].map(([label,exams])=>({label,value:exams.reduce((n,r)=>n+r.total,0)})).sort((a,b)=>b.value-a.value).slice(0,10)}/></section>}
  {!rows.length&&<section className={panel}><p className="text-sm">Nenhuma prova com identificação cadastrada no banco.</p></section>}
  {Array.from(groups.entries()).map(([board,exams])=><section key={board} className={panel}>
   <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">{board}</h3><span className="text-xs text-[var(--rsa-muted)]">{number(exams.length)} provas / cadernos · {number(exams.reduce((n,r)=>n+r.total,0))} questões</span></div>
   <div className="mt-2 divide-y divide-[var(--rsa-line)]">
    {exams.map(r=>{
     const details=[r.day?r.day+"º dia":null,r.booklet?"Caderno "+r.booklet:null,r.exam_type?"Tipo "+r.exam_type:null].filter(Boolean);
     const other=r.total-r.published-r.suspended;
     return <div className="flex flex-wrap items-center justify-between gap-3 py-3" key={JSON.stringify([r.exam_name,r.exam_year,r.day,r.booklet,r.exam_type])}>
      <div><p className="font-medium">{r.exam_name}{r.exam_year?" · "+r.exam_year:""}</p><p className="mt-1 text-xs text-[var(--rsa-muted)]">{details.length?details.join(" · "):"Caderno/tipo não informado"}</p></div>
      <div className="text-right text-sm tabular-nums"><strong>{number(r.total)} questões</strong><p className="text-xs text-[var(--rsa-muted)]">{number(r.published)} publicadas{r.suspended?" · "+number(r.suspended)+" suspensas":""}{other?" · "+number(other)+" não publicadas":""}</p></div>
     </div>;
    })}
   </div>
  </section>)}
 </div>;
}
