import {alertIndicators,uniqueStudentCards,mergeStudentAlerts,type MentorCardAlert} from "@/lib/mentor-card-alerts";
import DiagnosticReport from "@/components/simulado/diagnostic-report";
import type { SimuladoDiagnostic } from "@/components/simulado/types";
import Link from "next/link";
import {conclusionLabels} from "@/lib/pedagogy/labels";
import StartSession from "@/components/pedagogy/start-session";
import {redirect,notFound} from "next/navigation";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";
import { getWorkspaceContext } from "@/lib/workspace-context";
import {ProfessionalAreaSwitcher} from "@/components/professional-area-switcher";
import WeeklyStudyCalendar from "./weekly-study-calendar";
import {saveMentorshipStudyPlan,createMentorshipGoal,updateMentorshipGoalStatus,updateMentorshipSession,cancelMentorshipSession,completeMentorshipSession} from "./actions";

function statusLabel(status:string){
 return status==="active"?"Acompanhamento ativo":status==="completed"?"Concluída":status==="cancelled"?"Cancelada":status||"Em andamento";
}
function dateLabel(value:string){
 return new Date(value).toLocaleDateString("pt-BR",{timeZone:"America/Recife",day:"2-digit",month:"long",year:"numeric"});
}
function toRecifeInput(value:string){
 const parts=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Recife",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(new Date(value));
 return parts.replace(" ","T").slice(0,16);
}

export default async function MentorDashboard({searchParams}:{searchParams:Promise<{aluno?:string}>}){
 const s=await createSupabaseServerClient();
 const user=await getRequestUser();
 if(!user) redirect("/login");
 const access=await getWorkspaceContext(user.id);
 if(!access.hasProfile)redirect("/");
 const p={role:access.role,full_name:access.name};
 const isAdmin=p.role==="admin";
 if(!isAdmin&&p.role!=="mentor"&&!access.mentor)redirect("/");
 const accompanimentAccess={is_enabled:access.monitor};
 const correctorAccess=access.corrector?{profile_id:user.id,is_enabled:true}:null;
 const expiry=Promise.resolve(s.rpc("expire_overdue_mentorship_goals"));
 let enrollmentsQuery=s.from("mentorship_enrollments").select("id,student_id,mentor_id,status,created_at,students:student_id(full_name),mentorship_plans(title)").order("created_at",{ascending:false});
 if(!isAdmin) enrollmentsQuery=enrollmentsQuery.eq("mentor_id",user.id);
 const [{data:enrollments,error},{data:room}]=await Promise.all([enrollmentsQuery,s.from("professional_meeting_rooms").select("meeting_url").eq("professional_id",user.id).eq("service","mentorship").maybeSingle(),expiry]);
 const rows=enrollments||[];
 const {data:cardAlertRows,error:cardAlertError}=await s.rpc("mentor_card_alerts");
 const cardAlerts=mergeStudentAlerts(rows,new Map<string,MentorCardAlert>(((cardAlertRows||[]) as MentorCardAlert[]).map(x=>[x.enrollment_id,x])));
 const studentCards=uniqueStudentCards(rows,cardAlerts);
 const studentIds=[...new Set(rows.map((r:any)=>r.student_id).filter(Boolean))];
 const {data:studentProfiles}=studentIds.length
  ? await s.from("profiles").select("id,full_name").in("id",studentIds)
  : {data:[] as any[]};
 const nameById=new Map((studentProfiles||[]).map((x:any)=>[x.id,x.full_name]));
 const resolvedSearchParams=await searchParams;
 const selectedId=resolvedSearchParams?.aluno;
 const selected=selectedId?rows.find((r:any)=>r.id===selectedId):null;
 if(selectedId&&!selected) notFound();
 let diagnostics:SimuladoDiagnostic[]=[];
 const assessments=new Map<string,string>();
 let study:any=null,goals:any[]=[],sessions:any[]=[],schedule:any[]=[],dailyTasks:any[]=[],missedTasks:any[]=[],checklistError=false,performance:any={essays:[],simulados:[],alerts:[]};
 if(selected){
  const rolloverPromise=Promise.resolve(s.rpc("rollover_mentorship_commitments",{target_enrollment_id:selected.id}));
  const [a,b,c,d,e,f,h,{data:reports},{data:qualitative},rollover]=await Promise.all([
   s.from("mentorship_study_plans").select("*").eq("enrollment_id",selected.id).maybeSingle(),
   s.from("mentorship_goals").select("*").eq("enrollment_id",selected.id).order("due_date"),
   s.from("mentorship_sessions").select("*").eq("enrollment_id",selected.id).order("scheduled_at",{ascending:false}),
   s.from("mentorship_study_schedule_items").select("id,weekday,starts_at,ends_at,subject,activity,notes").eq("enrollment_id",selected.id).order("weekday").order("starts_at"),
   s.rpc("mentor_get_student_performance",{target_enrollment_id:selected.id}),
   rolloverPromise.then(()=>s.from("mentorship_daily_tasks").select("id,weekday,title,details,status,time_period").eq("enrollment_id",selected.id).order("weekday").order("created_at")),
   rolloverPromise.then(()=>s.from("mentorship_missed_commitments").select("id,due_day,title,details,time_period").eq("enrollment_id",selected.id).order("due_day",{ascending:false}).limit(100)),
   s.from("simulado_diagnostics").select("*").eq("student_id",selected.student_id).order("updated_at",{ascending:false}),
   s.from("simulado_pedagogical_assessments").select("booking_id,conclusion").eq("student_id",selected.student_id),rolloverPromise
  ]);
  diagnostics=(reports||[]) as SimuladoDiagnostic[];
  for(const a of qualitative||[])assessments.set(a.booking_id,a.conclusion);
  study=a.data;goals=b.data||[];sessions=c.data||[];schedule=d.data||[];performance=e.data||performance;checklistError=!!(rollover.error||f.error||h.error);dailyTasks=f.data||[];missedTasks=h.data||[];
 }
 const activeCount=rows.filter((r:any)=>r.status==="active").length;
 const pendingGoals=goals.filter((g:any)=>g.status!=="completed").length;
 const completedGoals=goals.filter((g:any)=>g.status==="completed").length;
 return <main className="min-h-screen bg-[#f7f7f2] px-4 py-7 text-[#26383c] sm:px-7 sm:py-10">
  <div className="mx-auto max-w-6xl">
   <div className="flex flex-wrap items-center justify-between gap-4">
    <Link href="/mentor" className="text-sm font-semibold text-[#376d7a]">Mentoria S.A.</Link>
    <ProfessionalAreaSwitcher current="mentoria"/>
   </div>
   <p className="mt-8 text-xs font-bold uppercase tracking-[.18em] text-[#527f8b]">Área do mentor</p>
   <div data-rsa-page-title="group" className="mt-2 flex flex-wrap items-end justify-between gap-4">
    <div><h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{selected?"Acompanhamento do aluno":"Olá, "+(p.full_name||"mentor")+"."}</h1>
     <p className="mt-2 max-w-2xl text-sm text-[#6b797b]">{selected?"Organize o plano, acompanhe as metas e registre a evolução deste aluno.":"Sua central de acompanhamento: acompanhe sua carteira, organize estudos e conduza a evolução de cada aluno."}</p>
    </div>
    <div className="flex flex-wrap gap-2">
     {selected?<Link href="/mentor" className="rounded-xl border border-[#d6dfdc] bg-white px-4 py-3 text-sm font-semibold hover:bg-[#f0f4f2]">← Voltar aos alunos</Link>:null}
     <Link href="/mentor/perfil" className="rounded-xl border border-[#d6dfdc] bg-white px-4 py-3 text-sm font-semibold">Meu perfil público</Link>
     <Link href="/profissional/agenda" className="rounded-xl bg-[#376f7d] px-4 py-3 text-sm font-semibold text-white shadow-sm hover:bg-[#2d5e6a]">Gerenciar minha agenda →</Link>
     {correctorAccess?.is_enabled?<Link href="/corrector" className="rounded-xl border border-[#d6dfdc] bg-white px-4 py-3 text-sm font-semibold">Área de correção</Link>:null}
     {accompanimentAccess?.is_enabled?<Link href="/acompanhamento-monitor" className="rounded-xl border border-[#d6dfdc] bg-white px-4 py-3 text-sm font-semibold">Monitoria de simulados</Link>:null}
    </div>
   </div>
   {selected?<>
    <section className="mt-7 rounded-3xl border border-[#e0e6e1] bg-white p-5 shadow-sm sm:p-7">
     <div className="flex flex-wrap items-start justify-between gap-4">
      <div><p className="text-xs font-bold uppercase tracking-wider text-[#64818a]">Aluno acompanhado</p><h2 className="mt-2 text-2xl font-bold">{nameById.get(selected.student_id)||(selected as any).students?.full_name||"Nome não disponível"}</h2><p className="mt-1 text-sm text-[#718080]">{(selected.mentorship_plans as any)?.title||"Plano de mentoria"} · {statusLabel(selected.status)}</p><p className="mt-1 text-xs text-[#879392]">Vínculo desde {dateLabel(selected.created_at)}</p></div>
      {rows.filter(r=>r.student_id===selected.student_id&&r.id!==selected.id).length>0&&<details className="rounded-xl border border-[var(--rsa-line)] p-3 text-xs"><summary className="cursor-pointer font-semibold">Outros vínculos do aluno</summary>{rows.filter(r=>r.student_id===selected.student_id&&r.id!==selected.id).map(r=><Link key={r.id} href={"/mentor?aluno="+r.id} className="mt-2 block underline">{statusLabel(r.status)} · {dateLabel(r.created_at)}</Link>)}</details>}<Link href={"/profissional/aluno/"+selected.student_id} className="rounded-xl bg-[#7656a8] px-4 py-3 text-sm font-semibold text-white">Perfil pedagógico do aluno</Link>
      <Link href={"/profissional/aluno/"+selected.student_id+"?tab=questoes"} className="rounded-xl border border-[var(--rsa-line)] px-4 py-3 text-sm font-semibold">Desempenho e listas de questões</Link>
     </div>
     <div className="mt-6 grid gap-3 sm:grid-cols-3">
      <div className="rounded-2xl bg-[#f5f7f4] p-4"><p className="text-xs text-[#74817e]">Metas concluídas</p><p className="mt-1 text-2xl font-bold">{completedGoals}</p></div>
      <div className="rounded-2xl bg-[#f5f7f4] p-4"><p className="text-xs text-[#74817e]">Metas em aberto</p><p className="mt-1 text-2xl font-bold">{pendingGoals}</p></div>
      <div className="rounded-2xl bg-[#f5f7f4] p-4"><p className="text-xs text-[#74817e]">Encontros registrados</p><p className="mt-1 text-2xl font-bold">{sessions.length}</p></div>
     </div>
    </section>
    <div className="mt-6 grid gap-5 lg:grid-cols-2">
     <section className="rounded-3xl border border-[#e0e6e1] bg-white p-5 shadow-sm sm:p-6">
      <div className="flex items-center justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-wider text-[#64818a]">Organização</p><h2 className="mt-1 text-xl font-bold">Plano de estudos</h2></div><span className="rounded-lg bg-[#f0edfb] px-2.5 py-1 text-xs font-semibold text-[#7058a8]">Individual</span></div>
      <form action={saveMentorshipStudyPlan} className="mt-5 grid gap-3">
       <input type="hidden" name="enrollment_id" value={selected.id}/>
       <label className="grid gap-1 text-xs font-semibold text-[#596b6b]">Título do plano<input name="title" required defaultValue={study?.title||""} placeholder="Ex.: Plano de estudos — janeiro" className="rounded-xl border border-[#dce3df] bg-white px-3 py-3 text-sm font-normal text-[#26383c] outline-none focus:border-[#648e99]"/></label>
       <label className="grid gap-1 text-xs font-semibold text-[#596b6b]">Objetivo<input name="objective" defaultValue={study?.objective||""} placeholder="Qual é o principal objetivo deste planejamento?" className="rounded-xl border border-[#dce3df] bg-white px-3 py-3 text-sm font-normal text-[#26383c] outline-none focus:border-[#648e99]"/></label>
       <label className="grid gap-1 text-xs font-semibold text-[#596b6b]">Cronograma e orientações<textarea name="content" defaultValue={study?.content||""} rows={5} placeholder="Disciplinas, horários, conteúdos e orientações..." className="rounded-xl border border-[#dce3df] bg-white px-3 py-3 text-sm font-normal text-[#26383c] outline-none focus:border-[#648e99]"/></label>
       <button className="rounded-xl bg-[#376f7d] px-4 py-3 text-sm font-semibold text-white hover:bg-[#2d5e6a]">Salvar plano de estudos</button>
      </form>
     </section>
     <section className="rounded-3xl border border-[#e0e6e1] bg-white p-5 shadow-sm sm:p-6">
      <p className="text-xs font-bold uppercase tracking-wider text-[#64818a]">Acompanhamento contínuo</p><h2 className="mt-1 text-xl font-bold">Metas do aluno</h2>
      <div className="mt-4 space-y-3">{goals.length?goals.map((g:any)=><div key={g.id} className="rounded-2xl border border-[#e7ece8] p-3"><div className="flex items-start justify-between gap-3"><div><p className="font-semibold">{g.title}</p>{g.description?<p className="mt-1 text-xs text-[#718080]">{g.description}</p>:null}<p className="mt-1 text-xs text-[#8a9692]">Prazo: {g.due_date||"A definir"}</p></div><span className={"rounded-full px-2 py-1 text-[11px] font-semibold "+(g.status==="completed"?"bg-[#e6f3eb] text-[#39745e]":g.status==="not_completed"?"bg-red-50 text-red-700":g.status==="in_progress"?"bg-[#f0edfb] text-[#7058a8]":"bg-[#f5f1e6] text-[#8b7139]")}>{g.status==="completed"?"Concluída":g.status==="not_completed"?"Não cumprida":g.status==="in_progress"?"Em andamento":"Pendente"}</span></div>{g.status!=="not_completed"?<form action={updateMentorshipGoalStatus} className="mt-3 flex gap-2"><input type="hidden" name="enrollment_id" value={selected.id}/><input type="hidden" name="goal_id" value={g.id}/><select name="status" defaultValue={g.status} className="min-w-0 flex-1 rounded-lg border border-[#dce3df] bg-white p-2 text-xs text-[#26383c]"><option value="pending">Pendente</option><option value="in_progress">Em andamento</option><option value="completed">Concluída</option></select><button className="rounded-lg border border-[#dce3df] px-3 text-xs font-semibold">Atualizar</button></form>:<p className="mt-3 text-xs font-semibold text-red-700">Prazo encerrado. Esta meta foi registrada como não cumprida.</p>}</div>):<p className="rounded-xl bg-[#f7f8f5] p-4 text-sm text-[#718080]">Nenhuma meta cadastrada ainda. Crie as primeiras metas abaixo.</p>}</div>
      <form action={createMentorshipGoal} className="mt-5 grid gap-3 border-t border-[#e8ede9] pt-5">
       <input type="hidden" name="enrollment_id" value={selected.id}/>
       <label className="grid gap-1 text-xs font-semibold text-[#596b6b]">Novas metas <textarea name="goals" required rows={4} placeholder={"Uma meta por linha:\nRevisar funções orgânicas\nResolver 30 questões de biologia"} className="rounded-xl border border-[#dce3df] px-3 py-3 text-sm font-normal text-[#26383c]"/></label>
       <input name="description" placeholder="Orientação complementar (opcional)" className="rounded-xl border border-[#dce3df] px-3 py-3 text-sm"/>
       <label className="grid gap-1 text-xs font-semibold text-[#596b6b]">Prazo sugerido<input name="due_date" type="date" className="rounded-xl border border-[#dce3df] px-3 py-3 text-sm font-normal"/></label>
       <button className="rounded-xl bg-[#8068b4] px-4 py-3 text-sm font-semibold text-white">Adicionar metas ao checklist do aluno</button>
      </form>
     </section>
    </div>
    <section className="mt-6 rounded-3xl border border-[#e0e6e1] bg-white p-5 shadow-sm sm:p-6">
     {checklistError?<p role="alert" className="mt-4 rounded-xl border p-4 text-sm">Não foi possível carregar os compromissos. Recarregue a página antes de editar.</p>:<WeeklyStudyCalendar key={selected.id} enrollmentId={selected.id} initial={schedule} initialTasks={dailyTasks} missedTasks={missedTasks}/>}
    <section className="mt-6 rounded-3xl border border-[#e0e6e1] bg-white p-5 shadow-sm sm:p-6">
     <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-wider text-[#64818a]">Desempenho acadêmico</p><h2 className="mt-1 text-xl font-bold">Redações e simulados</h2><p className="mt-1 text-sm text-[#718080]">O mentor visualiza notas e devolutivas, sem acesso aos textos originais ou arquivos enviados.</p></div>{performance.alerts?.length?<span className="rounded-full bg-red-50 px-3 py-1.5 text-xs font-bold text-red-700">{performance.alerts.length} variação(ões) negativa(s)</span>:null}</div>
     {performance.alerts?.length?<div className="mt-4 space-y-2">{performance.alerts.map((a:any)=><div key={a.id} className="rounded-xl border border-red-200 bg-red-50 p-3"><p className="text-sm font-semibold text-red-800">Queda numérica em {a.source_type==="essay"?"redação":"simulado"}</p><p className="mt-1 text-xs text-red-700">Nota anterior: {a.previous_score} · Nota atual: {a.current_score} · Variação: {a.difference}</p>{a.source_type==="simulado"?<p className="mt-1 text-xs font-semibold">{conclusionLabels[assessments.get(a.source_id)||""]||"Aguardando avaliação qualitativa"}</p>:null}</div>)}</div>:<p className="mt-4 rounded-xl bg-[#f7f8f5] p-3 text-sm text-[#718080]">Nenhuma queda numérica registrada. A avaliação pedagógica está no perfil do aluno.</p>}
     <div className="mt-5 grid gap-4 lg:grid-cols-2">
      <div><h3 className="font-semibold">Últimas redações corrigidas</h3>{performance.essays?.length?performance.essays.slice(0,8).map((x:any)=><article key={x.id} className="mt-3 rounded-xl border border-[#e7ece8] p-4"><div className="flex items-start justify-between gap-3"><p className="font-semibold">{x.title||"Redação"}</p><strong className="text-lg text-[#376f7d]">{x.score??"—"}</strong></div><p className="mt-1 text-xs text-[#82908b]">{x.completed_at?new Date(x.completed_at).toLocaleDateString("pt-BR",{timeZone:"America/Recife"}):"Data não informada"}</p>{x.feedback?<p className="mt-3 whitespace-pre-wrap text-sm text-[#596b6b]">{x.feedback}</p>:<p className="mt-2 text-xs text-[#82908b]">Sem devolutiva geral registrada.</p>}</article>):<p className="mt-2 text-sm text-[#718080]">Nenhuma redação corrigida encontrada.</p>}</div>
      <div><h3 className="font-semibold">Correções de simulados</h3>{diagnostics.slice(0,8).map(report=><DiagnosticReport key={report.booking_id} report={report}/>)}{performance.simulados?.length?performance.simulados.slice(0,8).map((x:any)=><article key={x.id} className="mt-3 rounded-xl border border-[#e7ece8] p-4"><div className="flex items-start justify-between gap-3"><p className="font-semibold">Simulado</p><strong className="text-lg text-[#376f7d]">{x.score??"—"}</strong></div><p className="mt-1 text-xs text-[#82908b]">{new Date(x.created_at).toLocaleDateString("pt-BR",{timeZone:"America/Recife"})}</p>{x.feedback?<p className="mt-3 whitespace-pre-wrap text-sm text-[#596b6b]">{x.feedback}</p>:<p className="mt-2 text-xs text-[#82908b]">Sem devolutiva registrada.</p>}</article>):<p className="mt-2 text-sm text-[#718080]">Nenhum simulado corrigido encontrado.</p>}</div>
     </div>
    </section>
    <p className="text-xs font-bold uppercase tracking-wider text-[#64818a]">Histórico</p><h2 className="mt-1 text-xl font-bold">Encontros de mentoria</h2>
     {sessions.length?<div className="mt-4 grid gap-3 md:grid-cols-2">{sessions.map((x:any)=><article key={x.id} className="rounded-2xl border border-[#e7ece8] p-4"><p className="font-semibold">{new Date(x.scheduled_at).toLocaleString("pt-BR",{timeZone:"America/Recife"})}</p><p className="mt-1 text-xs text-[#718080]">{x.duration_minutes} minutos · {x.status}</p>{x.notes?<p className="mt-3 whitespace-pre-wrap text-sm">{x.notes}</p>:null}{x.status==="scheduled"?<StartSession studentId={selected.student_id} service="mentorship" bookingId={x.id} meeting={x.meeting_url||room?.meeting_url}/>:null}{x.status==="scheduled"?<div className="mt-3 flex flex-wrap gap-3"><form action={completeMentorshipSession}><input type="hidden" name="enrollment_id" value={selected.id}/><input type="hidden" name="session_id" value={x.id}/><button className="text-xs font-semibold text-[#39745e] underline">Marcar como realizado</button></form><form action={cancelMentorshipSession}><input type="hidden" name="session_id" value={x.id}/><button className="text-xs text-red-600 underline">Cancelar</button></form></div>:null}</article>)}</div>:<p className="mt-4 rounded-xl bg-[#f7f8f5] p-4 text-sm text-[#718080]">Os encontros solicitados pelo aluno aparecerão aqui.</p>}
    </section>
   </>:<>
    <section className="mt-7 grid gap-3 sm:grid-cols-3">
     <div className="rounded-2xl border border-[#e0e6e1] bg-white p-5 shadow-sm"><p className="text-xs font-semibold text-[#74817e]">Alunos na carteira</p><p className="mt-2 text-3xl font-bold">{rows.length}</p></div>
     <div className="rounded-2xl border border-[#e0e6e1] bg-white p-5 shadow-sm"><p className="text-xs font-semibold text-[#74817e]">Acompanhamentos ativos</p><p className="mt-2 text-3xl font-bold">{activeCount}</p></div>
     <div className="rounded-2xl border border-[#e0e6e1] bg-white p-5 shadow-sm"><p className="text-xs font-semibold text-[#74817e]">Agenda e disponibilidade</p><p className="mt-2 text-sm font-semibold">Organize seus horários</p><Link href="/profissional/agenda" className="mt-2 inline-block text-xs font-semibold text-[#376f7d] underline">Abrir calendário semanal</Link><Link href="/profissional/salas" className="mt-2 block text-xs font-semibold text-[#376f7d] underline">Configurar sala do Google Meet</Link></div>
    </section>
    <section className="mt-8">
     <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-wider text-[#64818a]">Sua carteira</p><h2 className="mt-1 text-2xl font-bold">Meus alunos</h2><p className="mt-1 text-sm text-[#718080]">Selecione um aluno para abrir seu resumo e trabalhar no acompanhamento individual.</p></div><span className="rounded-full bg-[#eaf1ef] px-3 py-1.5 text-xs font-semibold text-[#47716c]">{studentCards.length} aluno(s)</span></div>
     {error?<p className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">Não foi possível carregar sua carteira: {error.message}</p>:!rows.length?<div className="mt-5 rounded-3xl border border-dashed border-[#cfdad5] bg-white p-8 text-center"><div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#edf3ef] text-xl">◎</div><h3 className="mt-3 text-lg font-semibold">Sua carteira ainda está vazia</h3><p className="mx-auto mt-2 max-w-lg text-sm text-[#718080]">Quando um aluno contratar a mentoria e escolher você, o vínculo aparecerá aqui automaticamente.</p></div>:<div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">{studentCards.map((r:any)=>{const indicators=alertIndicators(cardAlerts.get(r.id));const name=nameById.get(r.student_id)||(r as any).students?.full_name||"Nome não disponível";return <Link key={r.id} href={"/mentor?aluno="+encodeURIComponent(r.id)} className="group rounded-3xl border border-[#e0e6e1] bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-[#a8c2bf] hover:shadow-md"><div className="flex items-start justify-between gap-3"><div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#edf3ef] text-lg font-bold text-[#47716c]">{String(name).trim().charAt(0).toUpperCase()||"A"}</div><span className={"rounded-full px-2.5 py-1 text-[11px] font-semibold "+(r.status==="active"?"bg-[#e6f3eb] text-[#39745e]":"bg-[#f2f2ed] text-[#737c77]")}>{statusLabel(r.status)}</span></div><h3 className="mt-4 text-lg font-bold group-hover:text-[#376f7d]">{name}</h3><p className="mt-1 text-sm text-[#718080]">{(r.mentorship_plans as any)?.title||"Mentoria individual"}</p>{cardAlertError?<p className="mt-3 text-xs text-[var(--rsa-muted)]">Avisos indisponíveis. Abra o acompanhamento.</p>:indicators.length?<ul className="mt-3 space-y-1.5">{indicators.map((a,i)=><li key={i} className={"break-words rounded-lg border px-2.5 py-1.5 text-xs font-semibold "+(a.level==="critical"?"border-red-300/70 bg-red-50 text-red-800":a.level==="warning"?"border-amber-300/70 bg-amber-50 text-amber-900":"border-[var(--rsa-line)] bg-[var(--rsa-surface-2)] text-[var(--rsa-text)]")}>{a.text}</li>)}</ul>:r.status==="active"?<p className="mt-3 text-xs text-[var(--rsa-muted)]">Sem alertas recentes.</p>:null}<p className="mt-4 border-t border-[#edf0ed] pt-3 text-xs text-[#82908b]">Aluno desde {dateLabel(r.created_at)}</p><p className="mt-3 text-sm font-semibold text-[#376f7d]">Abrir acompanhamento →</p>{rows.filter(x=>x.student_id===r.student_id).length>1&&<p className="mt-1 text-xs text-[var(--rsa-muted)]">{rows.filter(x=>x.student_id===r.student_id).length} vínculos · histórico preservado</p>}</Link>})}</div>}
    </section>
   </>}
  </div>
 </main>;
}
