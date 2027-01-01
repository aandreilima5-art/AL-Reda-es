import Link from "next/link";
import {AcademicTrend} from "@/components/analytics/academic-performance";
import {point,type PerformancePoint} from "@/lib/academic-performance";
import EvolutionPanel from "@/components/simulado/evolution-panel";
import {getSimuladoHistory} from "@/lib/simulado-history-server";
import QuestionStats from "@/components/question-bank/stats";
import {IndividualGuidance} from "@/components/question-bank/diagnostics";
import type {Diagnostic} from "@/lib/question-bank/types";
import type {Stats} from "@/lib/question-bank/types";
import MonitoringIntakeSummary from "@/components/pedagogy/monitoring-intake-summary";
import type {MonitoringIntake} from "@/lib/pedagogy/monitoring-intake";
import MonitoringFeedbackFields,{type MonitoringRubric} from "@/components/pedagogy/monitoring-feedback-fields";
import MonitoringCriterionResults from "@/components/pedagogy/monitoring-criterion-results";
import DisclosureSection from "@/components/pedagogy/disclosure-section";
import ProntuarioHistory from "@/components/pedagogy/prontuario-history";
import {notFound,redirect} from "next/navigation";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";
import {addPedagogicalNote,saveEssayMonitoringReport} from "./actions";
import {conclusionLabels,difficultyLabels,coverageLabels,causeLabels} from "@/lib/pedagogy/labels";

const services:Record<string,string>={admin:"Administração",mentorship:"Mentoria",essay:"Redação",simulado:"Simulados",lesson:"Aula particular",interactive:"Monitoria interativa"};
const walletNames:Record<string,string>={essay:"Correção de redação",monitoring:"Monitoria de redação",mentorship:"Mentoria",accompaniment:"Correção de simulado",privateLesson:"Aulas particulares",interactive:"Monitoria interativa"};
const statusNames:Record<string,string>={scheduled:"Agendado",booked:"Reservado",recorded:"Registro salvo",record_pending:"Registro pendente",completed:"Realizado",cancelled:"Cancelado",pending:"Pendente",accepted:"Aceito",declined:"Recusado",in_progress:"Em andamento",not_completed:"Não cumprida"};
const panel="rounded-2xl border border-[var(--rsa-line)] bg-[var(--rsa-surface)] p-5";
const field="mt-1 w-full rounded-xl border border-[var(--rsa-line)] bg-[var(--rsa-bg)] p-3 text-sm";
const date=(v:string)=>new Date(v).toLocaleString("pt-BR",{timeZone:"America/Recife",dateStyle:"short",timeStyle:"short"});
const pct=(r:any)=>r.question_count>r.annulled_count?Math.round(1000*r.correct_count/(r.question_count-r.annulled_count))/10+"%":r.score!=null?String(r.score):"—";

export default async function PedagogicalProfile({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{tab?:string;saved?:string;service?:string;booking?:string;reportError?:string;editar?:string}>}){
 const {id}=await params;const query=await searchParams;
 if(!/^[0-9a-f-]{36}$/i.test(id))notFound();
 const s=await createSupabaseServerClient();const user=await getRequestUser();if(!user)redirect("/login");
 const {data,error}=await s.rpc("get_pedagogical_profile",{target_student:id});if(error||!data)notFound();
 const {student,scopes,notes,credits,essays,exams,encounters,goals,assessments}=data as {student:any;scopes:string[];notes:any[];credits:Record<string,number>;essays:any[];exams:any[];encounters:any[];goals:any[];assessments:any[]};
 const full=scopes.includes("admin")||scopes.includes("mentorship");
 const bankAllowed=full||scopes.some(x=>["simulado","lesson","interactive"].includes(x));
 const tabs=[["visao","Visão geral"],["prontuario","Prontuário"],...(full||scopes.includes("essay")||scopes.includes("simulado")?[["desempenho","Desempenho"]]:[]),...(bankAllowed?[["questoes","Questões"]]:[]),["encontros","Encontros"],["creditos","Créditos"],...(full?[["metas","Metas"]]:[])];
 const tab=tabs.some(t=>t[0]===query.tab)?query.tab:"visao";
 const simuladoAllowed=full||scopes.includes("simulado");
 const simuladoHistory=simuladoAllowed&&(tab==="visao"||tab==="desempenho")?await getSimuladoHistory(id):{attempts:[],error:false};
 const lastAttempt=simuladoHistory.attempts[0];
 const {data:bankStats,error:bankError}=tab==="questoes"?await s.rpc("qb_stats",{p_student:id}):{data:null,error:null};
 const {data:guidance,error:guidanceError}=tab==="questoes"?await s.rpc("qb_student_guidance",{p_student:id}):{data:null,error:null};
 const next=encounters.filter(x=>["scheduled","booked"].includes(x.status)&&Date.parse(x.starts_at)>Date.now()).sort((a,b)=>a.starts_at.localeCompare(b.starts_at))[0];
 const back=scopes.includes("admin")?"/admin/alunos":scopes.includes("mentorship")?"/mentor":scopes.includes("essay")?"/corrector/monitoria":scopes.includes("simulado")?"/acompanhamento-monitor":scopes.includes("lesson")?"/professor":"/monitoria-interativa";
 const validEssayBooking=query.service==="essay"&&query.booking&&/^[0-9a-f-]{36}$/i.test(query.booking);
 const {data:monitoringReport}=validEssayBooking?await s.rpc("get_essay_monitoring_report",{target_booking:query.booking,target_student:id}):{data:null};
 const appointment=monitoringReport?{id:monitoringReport.id,service:"essay",starts_at:monitoringReport.starts_at}:encounters.find(e=>e.id===query.booking&&e.service===query.service&&scopes.includes(e.service));
 const recording=Boolean(monitoringReport?.can_record);
 const studentFeedback=monitoringReport?.student_feedback;
 let correctedPdfUrl:string|null=null;
 if(recording&&studentFeedback?.corrected_pdf_path){
  const {data:signed}=await s.storage.from("monitoring-corrections").createSignedUrl(studentFeedback.corrected_pdf_path,300);
  correctedPdfUrl=signed?.signedUrl||null;
 }
 const intake=monitoringReport?.intake as MonitoringIntake|null|undefined;
 const latestGradedEssay=essays.find(e=>e.score!=null);
 const encounterIds=tab==="encontros"?encounters.filter(e=>e.service==="essay").map(e=>e.id):[];
 const {data:encounterIntakes}=encounterIds.length?await s.rpc("list_essay_monitoring_intakes",{target_slots:encounterIds}):{data:[]};
 const encounterIntakeMap=new Map(((encounterIntakes||[]) as MonitoringIntake[]).map(i=>[i.booking_id,i] as const));
 const {data:rubrics,error:rubricsError}=recording?await s.rpc("list_essay_monitoring_rubrics",{target_booking:monitoringReport.id,target_student:id}):{data:null,error:null};
 let monitoringPdf:string|null=null;
 if(monitoringReport){
  const {data:path}=await s.rpc("monitoring_pdf_path",{target_slot_id:monitoringReport.id});
  if(path){const {data}=await s.storage.from("monitoring-essays").createSignedUrl(path,900,{download:"redacao.pdf"});monitoringPdf=data?.signedUrl||null;}
 }

 const link=(v:string)=>"/profissional/aluno/"+id+"?tab="+v;
 return <main className="min-h-screen bg-[var(--rsa-bg)] text-[var(--rsa-text)]"><div className="mx-auto max-w-6xl space-y-5 px-4 py-8 sm:px-6">
 <Link href={back} className="text-sm font-semibold underline">← Voltar à área profissional</Link>
 <header data-rsa-page-title="group" className={panel+" flex flex-wrap items-center gap-4"}>
 <div className="grid h-14 w-14 place-items-center rounded-2xl bg-[var(--rsa-accent-soft)] text-xl font-bold">{String(student.name||"Aluno").split(/\s+/).slice(0,2).map((p:string)=>p[0]).join("").toUpperCase()}</div>
 <div className="min-w-0 flex-1"><p className="text-xs text-[var(--rsa-muted)]">Perfil pedagógico • Acesso interno</p><h1 className="text-2xl font-bold sm:text-3xl">{student.name||"Aluno"}</h1><p className="mt-1 text-xs text-[var(--rsa-muted)]">Conta desde {date(student.created_at)} · {full?"Acompanhamento integral":scopes.map(v=>services[v]).join(" · ")}</p></div>
 <Link href={monitoringReport?"/corrector/monitoria#atendimentos-recentes":link("prontuario")} className="rounded-xl bg-[#7656a8] px-4 py-3 text-sm font-semibold text-white">{monitoringReport?"Voltar aos atendimentos":"Registrar atendimento"}</Link>
 </header>
 <nav aria-label="Perfil pedagógico" className="flex gap-2 overflow-x-auto border-b border-[var(--rsa-line)] pb-2">{tabs.map(([key,label])=><Link key={key} href={link(key)} aria-current={tab===key?"page":undefined} className={"whitespace-nowrap rounded-lg px-4 py-2 text-sm font-semibold "+(tab===key?"bg-[#7656a8] text-white":"hover:bg-[var(--rsa-accent-soft)]")}>{label}</Link>)}</nav>
 {tab==="visao"?<>
 <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
 {(full||scopes.includes("essay"))&&<div className={panel}><p className="text-xs text-[var(--rsa-muted)]">Última redação</p><strong className="mt-1 block text-3xl">{latestGradedEssay?.score??"—"}{latestGradedEssay?.score_max!=null&&<span className="text-sm font-medium"> / {latestGradedEssay.score_max}</span>}</strong><p className="mt-2 text-xs">{latestGradedEssay?.title||"Sem correções"}{latestGradedEssay?.source==="monitoring"&&" · Monitoria de redação"}</p></div>}
 {(full||scopes.includes("simulado"))&&<div className={panel}><p className="text-xs text-[var(--rsa-muted)]">Último simulado</p><strong className="mt-1 block text-3xl">{lastAttempt?pct(lastAttempt):exams[0]?pct(exams[0]):"—"}</strong><p className="mt-2 text-xs">{lastAttempt?.exam_title||exams[0]?.exam_title||"Sem diagnóstico"}</p></div>}
 {full&&<div className={panel}><p className="text-xs text-[var(--rsa-muted)]">Metas concluídas</p><strong className="mt-1 block text-3xl">{goals.filter(g=>g.status==="completed").length}/{goals.length}</strong></div>}
 <div className={panel}><p className="text-xs text-[var(--rsa-muted)]">Próximo atendimento</p><strong className="mt-2 block text-lg">{next?services[next.service]:"Sem agendamento"}</strong>{next&&<p className="mt-1 text-xs">{date(next.starts_at)}</p>}</div>
 </section>
 <section className={panel}><h2 className="text-lg font-semibold">Último registro interno</h2>{notes.length?<><p className="mt-2 text-xs text-[var(--rsa-muted)]">{notes[0].monitoring_report?"Monitoria de redação":services[notes[0].service]} · {notes[0].author_name} · {date(notes[0].created_at)}</p>{notes[0].monitoring_report&&notes[0].score!=null&&<p className="mt-2 text-sm font-semibold">Nota da monitoria: {notes[0].score}/{notes[0].score_max}</p>}<p className="mt-3 line-clamp-3 whitespace-pre-wrap text-sm">{notes[0].observations}</p><p className="mt-2 line-clamp-2 whitespace-pre-wrap text-sm">{notes[0].improvements}</p></>:<p className="mt-3 text-sm text-[var(--rsa-muted)]">Nenhuma anotação registrada.</p>}<Link href={link("prontuario")} className="mt-4 inline-block text-sm font-semibold underline">Abrir prontuário</Link></section>
 {(full||scopes.includes("simulado"))&&<section className={panel}><h2 className="font-semibold">Análise pedagógica dos simulados</h2>{assessments.length?<><p className="mt-2 text-sm font-semibold">{conclusionLabels[assessments[0].conclusion]}</p><p className="mt-2 whitespace-pre-wrap text-sm">{assessments[0].justification}</p></>:<p className="mt-2 text-sm text-[var(--rsa-muted)]">Nenhuma avaliação qualitativa registrada. A variação de acertos não determina regressão.</p>}<Link href={link("desempenho")} className="mt-3 inline-block text-sm font-semibold underline">Ver evolução por conteúdo</Link></section>}
 </>:tab==="prontuario"?<>
 {query.saved&&<p role="status" className="rounded-xl border border-emerald-600/25 bg-emerald-600/10 px-4 py-3 text-sm font-medium text-emerald-700 dark:text-emerald-300">Registro salvo com sucesso.</p>}
 {query.reportError&&<p role="alert" className="rounded-lg bg-red-600/10 p-3 text-sm text-red-700">{query.reportError==="pdf"?"Não foi possível anexar o arquivo. Envie um PDF válido de até 4 MB; para substituir, não marque remover.":query.reportError==="score"?"Informe uma nota válida, de zero até a nota máxima.":query.reportError==="criteria"?"Confira o modelo, as notas e a devolutiva de todas as competências antes de publicar.":"Não foi possível salvar o registro. Confira os campos e tente novamente."}</p>}
 <DisclosureSection id="registro" key={String(query.booking||"novo")+":"+String(query.editar||"")+":"+String(query.saved||"")+":"+String(query.reportError||"")}
  title={recording?(monitoringReport.report_id?"Editar registro":"Registrar novo atendimento"):"Registrar novo atendimento"}
  description={appointment?services[appointment.service]+" · "+date(appointment.starts_at):"Anotações do atendimento e acompanhamento do aluno"}
  accessory={recording&&studentFeedback?<span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--rsa-accent-soft)] px-3 py-1 text-xs font-semibold text-[var(--rsa-text)]"><span aria-hidden="true" className={"h-2 w-2 rounded-full "+(studentFeedback.published?"bg-emerald-500":"bg-amber-500")}/>{studentFeedback.published?"Publicada":"Rascunho"}</span>:null}
  initialOpen={Boolean(query.reportError||(!query.saved&&query.editar==="1"))} className="rounded-2xl">
 <form action={recording?saveEssayMonitoringReport:addPedagogicalNote} className="space-y-4">
 <input type="hidden" name="student_id" value={id}/>{appointment&&<input type="hidden" name="booking_id" value={appointment.id}/>}
 
 {monitoringReport&&<><h3 className="font-semibold">Ficha pré-atendimento</h3><MonitoringIntakeSummary intake={intake}/></>}
 {monitoringReport&&<div className="flex flex-wrap items-center gap-3">{monitoringPdf?<a href={monitoringPdf} className="rounded-lg border border-[var(--rsa-line)] px-4 py-2 text-sm font-semibold">Baixar redação PDF</a>:<span className="text-xs text-[var(--rsa-muted)]">Sem PDF disponível para este agendamento.</span>}{!recording&&<span className="text-xs text-[var(--rsa-muted)]">A nota e o registro final ficam disponíveis a partir do início da monitoria.</span>}</div>}
 {recording?<input type="hidden" name="service" value="essay"/>:<label className="block text-sm font-medium">Área do atendimento<select name="service" className={field} defaultValue={appointment?.service||(scopes.includes(query.service||"")?query.service:scopes[0])}>{(appointment?[appointment.service]:scopes).map(x=><option key={x} value={x}>{services[x]}</option>)}</select></label>}
 {recording&&<DisclosureSection title="Devolutiva para o aluno" description="Modelo, competências, parecer e PDF corrigido" initialOpen={true} className="border-emerald-600/25" accessory={<span className="text-xs font-medium text-[var(--rsa-muted)]">Visível após publicar</span>}>
 <MonitoringFeedbackFields key={monitoringReport.id} models={(rubrics||[]) as MonitoringRubric[]} initial={studentFeedback} defaultTopic={intake?.topic} preferredRubricId={intake?.preferred_rubric_id} modelsError={!!rubricsError} correctedPdfUrl={correctedPdfUrl} previousPrivateScore={monitoringReport.score!=null?monitoringReport.score+"/"+monitoringReport.score_max:null}/>
 </DisclosureSection>}
 <DisclosureSection title={recording?"Anotações internas":"Registro interno"} description="Acesso exclusivo da equipe profissional" initialOpen={!recording}>
 <fieldset className="space-y-3"><legend className="sr-only">Anotações internas — apenas profissionais</legend>
  {([["observations","Anotações do atendimento"],["improvements","Pontos de melhoria internos"],["next_steps","Orientações e próximos passos internos"]] as const).map(([name,label])=><label key={name} className="block text-sm font-medium">{label}<textarea name={name} required={!recording&&name==="observations"} rows={3} maxLength={5000} defaultValue={recording?monitoringReport[name]??"":""} className={field}/></label>)}
 </fieldset></DisclosureSection>
 <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--rsa-line)] pt-3"><button className="rounded-xl bg-[#7656a8] px-5 py-3 text-sm font-semibold text-white">{recording?"Salvar registro e devolutiva":"Salvar registro"}</button></div></form>
 </DisclosureSection>
 <ProntuarioHistory notes={notes} encounters={encounters} studentId={id} editable={scopes.includes("essay")&&!full} currentBooking={recording?monitoringReport.id:undefined}/>

 </>:tab==="creditos"?<section className={panel}><h2 className="text-lg font-semibold">Carteira de créditos</h2><div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{Object.entries(credits).map(([k,v])=><div key={k} className="rounded-xl border border-[var(--rsa-line)] p-4"><p className="text-sm">{walletNames[k]}</p><strong className="mt-2 block text-2xl">{v}</strong></div>)}</div>{scopes.includes("admin")&&<Link href={"/admin/creditos?student="+id} className="mt-4 inline-block text-sm font-semibold underline">Gerenciar créditos</Link>}</section>
 :tab==="encontros"?<section className={panel}><h2 className="text-lg font-semibold">Histórico e próximos encontros</h2>{encounters.length?encounters.map(e=><div key={e.service+e.id} className="mt-3 flex flex-wrap justify-between gap-2 border-t border-[var(--rsa-line)] pt-3"><div><p className="font-semibold">{services[e.service]}</p><p className="text-xs text-[var(--rsa-muted)]">{date(e.starts_at)} · {e.professional||"Profissional não identificado"}</p>{e.service==="essay"&&<MonitoringIntakeSummary intake={encounterIntakeMap.get(e.id)}/>}</div><span className="rounded-full bg-[var(--rsa-accent-soft)] px-3 py-1 text-xs">{statusNames[e.status]||e.status}</span></div>):<p className="mt-3 text-sm">Nenhum encontro registrado.</p>}</section>
 :tab==="questoes"?<div className="space-y-4">{full&&<Link href={"/profissional/questoes?tab=provas&student="+id} className="rsa-action inline-block rounded-lg px-4 py-2 text-sm font-semibold">Atribuir lista de questões</Link>}{bankError||!bankStats?<p className={panel}>Não foi possível carregar o desempenho no banco de questões.</p>:<QuestionStats data={bankStats as Stats} professional/>}{guidanceError?<p className={panel}>Não foi possível consultar os direcionamentos individuais.</p>:<IndividualGuidance data={(guidance||[]) as Diagnostic[]}/>}</div>
 :tab==="metas"?<section className={panel}><h2 className="text-lg font-semibold">Metas de mentoria</h2>{goals.length?goals.map(g=><div key={g.id} className="mt-3 flex flex-wrap justify-between gap-2 border-t border-[var(--rsa-line)] pt-3"><div><p className="font-semibold">{g.title}</p><p className="text-xs">Prazo: {g.due_date||"Sem prazo"}</p></div><span className="text-sm">{statusNames[g.status]||g.status}</span></div>):<p className="mt-3 text-sm">Nenhuma meta ativa.</p>}</section>
 :<div className="grid gap-4 lg:grid-cols-2">
 <div className="lg:col-span-2"><AcademicTrend title="Evolução acadêmica" series={[
 ...(full||scopes.includes("essay")?[{label:"Redações",points:essays.map(e=>point(String(e.id),e.title,e.completed_at,e.score,e.score_max??e.rubric_snapshot?.max_score,e.source==="monitoring"?"Monitoria":"Correção")).filter((p):p is PerformancePoint=>p!==null)}]:[]),
 ...(simuladoAllowed?[{label:"Conferências de gabarito",points:simuladoHistory.attempts.filter(a=>a.source==="cartão").map(a=>point(a.id,a.exam_title,a.date,a.correct_count,a.question_count-a.annulled_count,"Gabarito")).filter((p):p is PerformancePoint=>p!==null)},{label:"Diagnósticos do monitor",points:simuladoHistory.attempts.filter(a=>a.source==="atendimento").map(a=>point(a.id,a.exam_title,a.date,a.correct_count,a.question_count-a.annulled_count,"Monitor")).filter((p):p is PerformancePoint=>p!==null)}]:[])
 ]}/></div>
 {simuladoAllowed&&<div className="lg:col-span-2">{simuladoHistory.error?<p className={panel}>Não foi possível consultar o histórico de evolução dos simulados.</p>:lastAttempt?<><EvolutionPanel groups={lastAttempt.groups} history={simuladoHistory.attempts.slice(1)} examTitle={lastAttempt.exam_title} examId={lastAttempt.exam_id} currentDate={lastAttempt.date}/><details className={panel+" mt-3"}><summary className="cursor-pointer font-semibold">Histórico integrado dos resultados ({simuladoHistory.attempts.length})</summary>{simuladoHistory.attempts.map(a=><div key={a.id} className="mt-2 flex flex-wrap justify-between gap-2 border-t border-[var(--rsa-line)] pt-2 text-sm"><span>{a.exam_title} · {a.source} · {date(a.date)}</span><strong>{a.correct_count}/{a.question_count-a.annulled_count} · {pct(a)}</strong></div>)}</details></>:<p className={panel}>Ainda não há cartões ou diagnósticos de simulados registrados para análise.</p>}</div>}
 {(full||scopes.includes("essay"))&&<section className={panel}><h2 className="mb-4 text-lg font-semibold">Redações corrigidas</h2>{essays.length?<div className="space-y-2.5">{essays.map(e=><DisclosureSection key={e.id} title={e.title} description={(e.source==="monitoring"?"Monitoria de redação · ":"Correção de redação · ")+date(e.completed_at)} accessory={<strong className="text-sm tabular-nums">{e.score??"—"}{e.score_max!=null?" / "+e.score_max:""}</strong>}>
  {e.feedback&&<p className="whitespace-pre-wrap break-words text-sm leading-6">{e.feedback}</p>}{e.source==="monitoring"&&<MonitoringCriterionResults rubric={e.rubric_snapshot} criteria={e.criterion_scores}/>}
  {e.improvements&&<p className="mt-3 whitespace-pre-wrap break-words text-sm"><strong>Pontos de melhoria: </strong>{e.improvements}</p>}{e.next_steps&&<p className="mt-3 whitespace-pre-wrap break-words text-sm"><strong>Orientações: </strong>{e.next_steps}</p>}
  </DisclosureSection>)}</div>:<p className="mt-3 text-sm text-[var(--rsa-muted)]">Nenhuma correção.</p>}</section>}
 {(full||scopes.includes("simulado"))&&<section className={panel}><h2 className="mb-4 text-lg font-semibold">Simulados e avaliação qualitativa</h2>{exams.length?<div className="space-y-2.5">{exams.map(e=>{const a=assessments.find(x=>x.booking_id===e.booking_id);return <DisclosureSection key={e.booking_id} title={e.exam_title} description={(e.question_count!=null?e.correct_count+"/"+(e.question_count-e.annulled_count)+" válidas · ":"")+date(e.date)} accessory={<strong className="text-sm tabular-nums">{pct(e)}</strong>}>
  {e.notes&&<p className="whitespace-pre-wrap break-words text-sm">{e.notes}</p>}{a?<div className="mt-3 rounded-xl bg-[var(--rsa-accent-soft)] p-3 text-sm"><p className="font-semibold">{conclusionLabels[a.conclusion]}</p><p className="mt-1 text-xs">{difficultyLabels[a.difficulty]} · {coverageLabels[a.coverage]}</p><p className="mt-2 whitespace-pre-wrap break-words">{a.justification}</p><p className="mt-2 text-xs">{a.author_name} · {date(a.updated_at)}</p>{Object.entries(a.error_causes||{}).length>0&&<details className="mt-2"><summary className="cursor-pointer font-medium">Classificação dos erros</summary>{Object.entries(a.error_causes).map(([n,v])=><p key={n} className="text-xs">Questão {n}: {causeLabels[String(v)]}</p>)}</details>}</div>:<p className="mt-2 text-xs text-[var(--rsa-muted)]">Avaliação qualitativa pendente.</p>}
  </DisclosureSection>})}</div>:<p className="mt-3 text-sm text-[var(--rsa-muted)]">Nenhum diagnóstico.</p>}</section>}

 </div>}
 </div></main>;
}
