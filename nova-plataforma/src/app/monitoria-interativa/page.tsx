import AgendaOverview from "@/components/agenda/agenda-overview";
import MediaDisplay from "@/components/monitoria/media-display";
import {loadMonitoringMedia} from "@/lib/supabase/monitoring-media";
import MediaComposer from "@/components/monitoria/media-composer";
import {BrandImage} from "@/components/design-provider";
import {APPLICATION_BRANDS} from "@/lib/application-brand";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";
import AccountMenu from "@/components/account-menu";
import QuestionAttachment from "@/components/question-attachment";
import { signedQuestionAttachments } from "@/lib/supabase/question-attachments";
import { ProfessionalAreaSwitcher } from "@/components/professional-area-switcher";
import WeeklySchedules, { MONITORIA_DAYS, type Subject, type WeeklySchedule } from "@/components/monitoria/weekly-schedules";
import { monitoriaAreaLabel } from "@/lib/monitoria/areas";
import { saveModuleSessionLinks, answerInteractiveQuestion, createInteractiveSession, saveWeeklySchedule, completeInteractiveSession, answerGeneralQuestion } from "./actions";

const days=MONITORIA_DAYS;
const dateLabel = (v: string) => new Date(v).toLocaleString("pt-BR",{timeZone:"America/Recife",weekday:"short",day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"});
const timeLabel = (v: string) => new Date(v).toLocaleTimeString("pt-BR",{timeZone:"America/Recife",hour:"2-digit",minute:"2-digit"});
const field = "mt-1 w-full rounded-xl border border-white/10 bg-[#0a2032] px-3 py-2.5 text-sm text-white";
const button = "rounded-xl bg-[#20d6a0] px-4 py-2.5 text-sm font-bold text-[#08283a] hover:bg-[#6ce7bc]";

function SessionLinks({session,subjects}:{session:{id:string;subject_id:string|null;status:string;meeting_url:string|null;recording_url:string|null;material_url:string|null};subjects:Subject[]}) {
 if(session.status==="cancelled")return null;
 return <details className="mt-4 rounded-xl border border-white/10 p-3"><summary className="cursor-pointer text-xs font-bold text-[#69f0c4]">Links da sessão, gravação e material</summary><form action={saveModuleSessionLinks} className="mt-3 grid gap-3"><input type="hidden" name="session_id" value={session.id}/>{session.subject_id?<input type="hidden" name="subject_id" value={session.subject_id}/>:<label className="text-xs text-slate-300">Disciplina<select name="subject_id" defaultValue="" className={field}><option value="">Sem área definida</option>{subjects.filter(d=>d.monitoring_area).map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label>}<label className="text-xs text-slate-300">Link da chamada<input type="url" name="meeting_url" maxLength={1500} defaultValue={session.meeting_url||""} className={field}/></label><label className="text-xs text-slate-300">Gravação<input type="url" name="recording_url" maxLength={1500} defaultValue={session.recording_url||""} className={field}/></label><label className="text-xs text-slate-300">Material complementar<input type="url" name="material_url" maxLength={1500} defaultValue={session.material_url||""} className={field}/></label><button className={button}>Salvar links</button></form></details>;
}

export default async function MonitorWorkspace({searchParams}:{searchParams:Promise<{saved?:string;answered?:string;error?:string;general?:string;generalPage?:string}>}) {
  const params = await searchParams;
  const supabase = await createSupabaseServerClient();
  const user=await getRequestUser();
  if (!user) redirect("/login");
  const [{data:profile},{data:legacy},{data:monitor}] = await Promise.all([
    supabase.from("profiles").select("full_name,role").eq("id",user.id).maybeSingle(),
    supabase.from("corrector_profiles").select("profile_id").eq("profile_id",user.id).maybeSingle(),
    supabase.from("interactive_monitor_profiles").select("is_enabled").eq("profile_id",user.id).maybeSingle()
  ]);
  const independent = monitor?.is_enabled === true;
  if (!independent && (profile?.role !== "corrector" || !legacy?.profile_id)) redirect("/");
  const {error:syncError} = await supabase.rpc("sync_interactive_monitoring_weekly_sessions");
  const [{data:sessions,error:sessionsError},{data:assigned},{data:catalog},{data:schedules,error:scheduleError},{count:pendingCount},{count:answeredCount}] = await Promise.all([
    supabase.from("interactive_monitoring_sessions").select("id,title,description,starts_at,ends_at,status,subject_id,subject_label,monitoring_area,meeting_url,recording_url,material_url,interactive_monitoring_questions(id,student_id,question,status,answer,topic_label,created_at,profiles:student_id(full_name))").eq("created_by",user.id).order("starts_at",{ascending:false}).limit(100),
    supabase.from("interactive_monitor_subjects").select("subject_id").eq("monitor_id",user.id),
    supabase.from("private_lesson_subjects").select("id,name,monitoring_area").eq("is_active",true).order("name"),
    supabase.from("interactive_monitor_weekly_schedules").select("*").eq("monitor_id",user.id),
    supabase.from("interactive_monitoring_questions").select("id,interactive_monitoring_sessions!inner(created_by)",{count:"exact",head:true}).eq("interactive_monitoring_sessions.created_by",user.id).eq("status","pending"),
    supabase.from("interactive_monitoring_questions").select("id,interactive_monitoring_sessions!inner(created_by)",{count:"exact",head:true}).eq("interactive_monitoring_sessions.created_by",user.id).eq("status","answered")
  ]);
  const subjects = (catalog || []).filter(d => (assigned || []).some(a => a.subject_id === d.id)) as Subject[];
  const weekly=(schedules||[]) as WeeklySchedule[];
  const mapped=subjects.filter(d=>d.monitoring_area);
  const subjectIds=subjects.map(d=>d.id);
  const generalPage=Math.max(1,Math.min(10000,Math.trunc(Number(params.generalPage)||1)));
  const [generalQueue,generalHistory]=await Promise.all([
    independent&&subjectIds.length ? supabase.from("student_general_questions")
      .select("id,student_name,subject_name,title,question,created_at,attachment_path,attachment_name",{count:"exact"})
      .eq("status","pending").neq("student_id",user.id).in("subject_id",subjectIds)
      .order("created_at",{ascending:true}).range((generalPage-1)*30,generalPage*30-1)
      : Promise.resolve({data:[],count:independent?0:null,error:null}),
    independent ? supabase.from("student_general_questions").select("id,student_name,subject_name,title,question,answer,answered_at,attachment_path,attachment_name",{count:"exact"})
      .eq("answered_by",user.id).eq("status","answered").order("answered_at",{ascending:false}).limit(30)
      : Promise.resolve({data:[],count:independent?0:null,error:null})
  ]);
  const reportQueue=independent?await supabase.rpc("qb_report_inbox",{p_status:"open",p_offset:0}):{data:null,error:null};
  const reportCount=reportQueue.error?null:Number(reportQueue.data?.open_count||0);
  const generalPending=generalQueue.count;
  const generalRows=(generalQueue.data||[]) as {id:string;student_name:string;subject_name:string;title:string;question:string;created_at:string;attachment_path:string|null;attachment_name:string|null}[];
  const generalAnswered=(generalHistory.data||[]) as {id:string;student_name:string;subject_name:string;title:string;question:string;answer:string|null;answered_at:string|null;attachment_path:string|null;attachment_name:string|null}[];
  const attachmentUrls=await signedQuestionAttachments(supabase,[...generalRows,...generalAnswered]);
  const generalPages=Math.max(1,Math.ceil((generalPending||0)/30));
  const now = Date.now();
  const records = sessions || [];
  const upcoming = records.filter(s=>s.status==="scheduled" && new Date(s.ends_at).getTime()>now).sort((a,b)=>Date.parse(a.starts_at)-Date.parse(b.starts_at));
  const history = records.filter(s=>s.status!=="scheduled" || new Date(s.ends_at).getTime()<=now);
  const pending = records.flatMap((s:any)=>(s.interactive_monitoring_questions||[]).filter((q:any)=>q.status==="pending").map((q:any)=>({...q,sessionTitle:s.title})));
  const answered = records.flatMap((s:any)=>(s.interactive_monitoring_questions||[]).filter((q:any)=>q.status==="answered").map((q:any)=>({...q,sessionTitle:s.title})));
  const [generalMedia,interactiveMedia]=await Promise.all([loadMonitoringMedia(supabase,"general",[...generalRows,...generalAnswered].map(q=>q.id)),loadMonitoringMedia(supabase,"interactive",[...pending,...answered].map(q=>q.id))]);
  const name = profile?.full_name?.trim() || "Monitor";
  const next = upcoming[0];
  return <main className="min-h-screen bg-[#071827] text-slate-100">
    <header className="sticky top-0 z-20 border-b border-white/10 bg-[#0b2033]/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-5 py-4">
        <Link href="/monitoria-interativa" className="flex items-center gap-3"><BrandImage brand="mentoria" alt={APPLICATION_BRANDS.mentoria.name} className="h-10 w-10 rounded-xl object-contain"/><div className="font-bold">Área do monitor<p className="text-xs font-normal text-[#69f0c4]">{APPLICATION_BRANDS.mentoria.name}</p></div></Link>
        <ProfessionalAreaSwitcher current="monitoria"/>
        <AccountMenu compact label={name.split(/\s+/)[0]} fullName={name} email={user.email||""}/>
      </div>
    </header>
    <div className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
      <section data-rsa-page-title="group" className="overflow-hidden rounded-[2rem] border border-white/10 bg-gradient-to-br from-[#123c48] via-[#102c42] to-[#292647] p-6 sm:p-9">
        <p className="text-xs font-semibold uppercase tracking-widest text-[#69f0c4]">Meu painel</p><h1 className="mt-2 text-3xl font-black sm:text-4xl">Olá, {name.split(/\s+/)[0]}!</h1>
        <div className="mt-4 flex flex-wrap gap-2">{subjects.length ? subjects.map(d=><span key={d.id} className="rounded-full bg-[#20d6a0]/15 px-4 py-2 text-sm font-bold text-[#8af5d2]">{d.name}</span>):<span className="text-sm text-slate-300">Monitoria interativa{independent?" · Nenhuma disciplina ativa":""}</span>}</div>
      </section>
      <nav className="mt-5 flex flex-wrap gap-2 text-sm font-semibold" aria-label="Seções do painel">
        {independent&&<Link href="/profissional/questoes?tab=relatos" className="rounded-full border border-[#69f0c4]/40 px-4 py-2 text-[#69f0c4] hover:bg-white/10">Erros reportados{reportCount!==null?" ("+reportCount+")":""}</Link>}
        {independent&&<Link href="/monitoria-interativa/inteligencia-pedagogica" className="rounded-full border border-[#69f0c4]/40 px-4 py-2 text-[#69f0c4] hover:bg-white/10">Inteligência pedagógica</Link>}
        {[["agenda","Agenda semanal"],["sessoes","Próximas sessões"],["duvidas","Perguntas das sessões"],["minhas-duvidas","Minhas Dúvidas"],["historico","Histórico"]].map(([id,label])=><a key={id} href={"#"+id} className="rounded-full border border-white/10 px-4 py-2 hover:bg-white/10">{label}</a>)}
      </nav>
      {params.saved||params.answered?<p role="status" className="mt-4 rounded-xl bg-emerald-500/15 p-4 text-sm text-emerald-200">Alterações registradas com sucesso.</p>:null}
      {params.error||sessionsError||scheduleError||(independent&&syncError)?<p role="alert" className="mt-4 rounded-xl bg-red-500/15 p-4 text-sm text-red-200">Não foi possível concluir ou carregar parte da operação. Confira os campos e tente novamente.</p>:null}
      <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          {label:"Próxima monitoria",value:next?dateLabel(next.starts_at):"Sem sessão",detail:next?next.title:"Configure a agenda semanal",tone:"text-[#69f0c4]"},
          {label:"Perguntas pendentes",value:pendingCount??"—",detail:"Enviadas para sessões interativas",tone:"text-amber-300"},
          {label:"Minhas Dúvidas",value:generalPending??"—",detail:"Pendentes nas suas disciplinas",tone:"text-violet-300"},
          {label:"Perguntas respondidas",value:answeredCount??"—",detail:"Total de respostas registradas",tone:"text-sky-300"}
        ].map(card=><article key={card.label} className="rounded-2xl border border-white/10 bg-[#10283d] p-5"><p className="text-xs font-semibold text-slate-400">{card.label}</p><p className={"mt-3 text-2xl font-black "+card.tone}>{card.value}</p><p className="mt-2 text-xs leading-5 text-slate-400">{card.detail}</p></article>)}
      </div>
      <div className="mt-6 flex flex-wrap gap-3"><Link href="/monitoria-interativa/individual" className="rounded-xl border border-[#69f0c4]/40 px-4 py-3 font-semibold text-[#69f0c4]">Agenda de monitoria individual</Link><Link href="/profissional/listas" className="rounded-xl border border-[#69f0c4]/40 px-4 py-3 font-semibold text-[#69f0c4]">Listas de exercícios</Link></div><section id="agenda" className="mt-7 scroll-mt-24 rounded-2xl border border-white/10 bg-[#10283d] p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-xl font-bold">Cronograma semanal por disciplina</h2><p className="mt-1 text-sm text-slate-400">Cada disciplina tem seu próprio horário fixo, sem substituir as demais. Horário de Recife.</p></div><span className="rounded-full bg-[#20d6a0]/10 px-3 py-1 text-xs font-bold text-[#69f0c4]">{weekly.filter(w=>w.is_active&&subjects.some(d=>d.id===w.subject_id)).length} recorrência(s) ativa(s)</span></div>
        <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">{days.map((day,i)=>{const slots=weekly.filter(w=>w.is_active&&w.weekday===i+1&&subjects.some(d=>d.id===w.subject_id));return <div key={day} className={"min-h-24 rounded-xl border p-3 "+(slots.length?"border-[#20d6a0]/50 bg-[#20d6a0]/10":"border-white/10 bg-[#0b2033]")}><p className="text-xs font-semibold text-slate-400">{day.split("-")[0]}</p>{slots.length?slots.map(w=><div key={w.subject_id} className="mt-2"><p className="text-sm font-bold text-[#69f0c4]">{String(w.starts_local).slice(0,5)}</p><p className="text-xs text-slate-200">{subjects.find(d=>d.id===w.subject_id)?.name} · {w.duration_minutes} min</p></div>):<p className="mt-2 text-xs text-slate-500">Livre</p>}</div>})}</div>
        {independent&&subjects.length?<><WeeklySchedules subjects={subjects} schedules={weekly} action={saveWeeklySchedule}/><p className="mt-3 text-xs text-slate-400">Sessões com perguntas enviadas preservam os horários já publicados. Você pode atualizar o link de uma sessão individualmente.</p></>:<p className="mt-3 text-xs text-slate-400">A administração precisa habilitar seu acesso e vincular as disciplinas.</p>}
      </section>
      <AgendaOverview/><section id="sessoes" className="mt-7 scroll-mt-24">
        <h2 className="text-xl font-bold">Próximas sessões <span className="ml-2 text-sm text-[#69f0c4]">{upcoming.length}</span></h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">{upcoming.map(s=><article key={s.id} className="rounded-2xl border border-white/10 bg-[#10283d] p-5"><p className="text-sm font-bold text-[#69f0c4]">{dateLabel(s.starts_at)} – {timeLabel(s.ends_at)}</p><p className="mt-1 text-xs text-violet-200">{monitoriaAreaLabel(s.monitoring_area)} · {s.subject_label||"Disciplina não definida"}</p><h3 className="mt-2 font-bold">{s.title}</h3>{s.description?<p className="mt-1 text-sm text-slate-300">{s.description}</p>:null}<p className="mt-4 text-xs text-slate-400">{(s.interactive_monitoring_questions||[]).length} pergunta(s) recebida(s)</p>{independent?<SessionLinks session={s} subjects={subjects}/>:null}</article>)}</div>
        {!upcoming.length?<p className="mt-3 rounded-xl border border-dashed border-white/15 p-5 text-sm text-slate-400">Nenhuma sessão agendada.</p>:null}
        {independent&&mapped.length?<details className="mt-4 rounded-2xl border border-white/10 bg-[#10283d] p-5"><summary className="cursor-pointer text-sm font-bold text-[#69f0c4]">Criar sessão avulsa</summary><form action={createInteractiveSession} className="mt-4 grid gap-3 sm:grid-cols-2"><label className="text-xs text-slate-300 sm:col-span-2">Disciplina<select required name="subject_id" className={field}>{mapped.map(d=><option key={d.id} value={d.id}>{d.name} · {monitoriaAreaLabel(d.monitoring_area)}</option>)}</select></label><label className="text-xs text-slate-300 sm:col-span-2">Título<input name="title" required minLength={3} maxLength={140} className={field}/></label><label className="text-xs text-slate-300">Início<input name="starts_at" required type="datetime-local" className={field}/></label><label className="text-xs text-slate-300">Término<input name="ends_at" required type="datetime-local" className={field}/></label><label className="text-xs text-slate-300 sm:col-span-2">Orientações<textarea name="description" rows={3} maxLength={2000} className={field}/></label><label className="text-xs text-slate-300 sm:col-span-2">Link da chamada (opcional)<input name="meeting_url" type="url" maxLength={1500} placeholder="https://meet.google.com/..." className={field}/></label><div><button className={button}>Publicar sessão</button></div></form></details>:null}
      </section>
      <section id="duvidas" className="mt-7 scroll-mt-24"><h2 className="text-xl font-bold">Perguntas pendentes das sessões <span className="ml-2 text-sm text-amber-300">{pendingCount??"—"}</span></h2>
        <div className="mt-4 space-y-3">{pending.map((q:any)=><article key={q.id} className="rounded-2xl border border-white/10 bg-[#10283d] p-5"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-bold">{q.profiles?.full_name||"Aluno"} · {q.sessionTitle}</p><Link href={"/profissional/aluno/"+q.student_id+"?tab=prontuario&service=interactive&booking="+q.id} className="text-xs font-semibold underline">Perfil pedagógico</Link><span className="rounded-full bg-amber-300/10 px-3 py-1 text-xs font-bold text-amber-200">Pendente</span></div><p className="mt-3 whitespace-pre-wrap text-sm text-slate-200">{q.question}</p>{q.topic_label&&<p className="mt-1 text-xs font-semibold">{q.topic_label}</p>}<MediaDisplay media={interactiveMedia} id={q.id} side="question"/><form action={answerInteractiveQuestion} className="mt-4"><input type="hidden" name="question_id" value={q.id}/><textarea name="answer" maxLength={4000} rows={3} placeholder="Escreva sua resposta ao aluno…" className={field}/><MediaComposer/><button className={"mt-2 "+button}>Registrar resposta</button></form></article>)}</div>
        {!pending.length?<p className="rounded-xl border border-dashed border-white/15 p-5 text-sm text-slate-400">Nenhuma pergunta pendente nas sessões exibidas.</p>:null}
      </section>
      <section id="minhas-duvidas" className="mt-7 scroll-mt-24">
        <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-bold">Minhas Dúvidas <span className="ml-2 text-sm text-violet-300">{generalPending??"—"}</span></h2><p className="mt-1 text-sm text-slate-400">Perguntas enviadas pelos alunos fora das sessões interativas, nas disciplinas atribuídas a você.</p></div>{independent?<span className="rounded-full bg-violet-400/10 px-3 py-1 text-xs font-bold text-violet-200">{generalHistory.count??"—"} respondidas por você</span>:null}</div>
        {params.general==="answered"?<p role="status" className="mt-4 rounded-xl bg-emerald-500/15 p-4 text-sm text-emerald-200">Resposta enviada e disponível para o aluno.</p>:params.general==="error"?<p role="alert" className="mt-4 rounded-xl bg-red-500/15 p-4 text-sm text-red-200">Não foi possível responder. A dúvida pode já ter sido respondida por outro monitor ou não estar mais disponível.</p>:null}
        {!independent?<p className="mt-4 rounded-xl border border-dashed border-white/15 p-5 text-sm text-slate-400">Solicite à administração o acesso de monitor e o vínculo com as disciplinas.</p>:generalQueue.error||generalHistory.error?<p role="alert" className="mt-4 rounded-xl bg-red-500/15 p-4 text-sm text-red-200">Não foi possível carregar a central de dúvidas.</p>:<>
          <div className="mt-4 space-y-3">{generalRows.map(q=><article key={q.id} className="rounded-2xl border border-violet-400/20 bg-[#10283d] p-5"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs font-bold text-violet-200">{q.subject_name} · {q.student_name} · {dateLabel(q.created_at)}</p><span className="rounded-full bg-amber-300/10 px-3 py-1 text-xs font-bold text-amber-200">Pendente</span></div><h3 className="mt-3 font-bold">{q.title}</h3><p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-slate-200">{q.question}</p><MediaDisplay media={generalMedia} id={q.id} side="question"/>{q.attachment_path?<QuestionAttachment name={q.attachment_name} url={attachmentUrls.get(q.attachment_path)}/>:null}<form action={answerGeneralQuestion} className="mt-4"><input type="hidden" name="question_id" value={q.id}/><textarea name="answer" maxLength={10000} rows={4} placeholder="Escreva sua explicação para o aluno…" className={field}/><MediaComposer/><button className={"mt-2 "+button}>Enviar resposta</button></form></article>)}</div>
          {!generalRows.length?<p className="mt-4 rounded-xl border border-dashed border-white/15 p-5 text-sm text-slate-400">Nenhuma dúvida pendente nesta página.</p>:null}
          {generalPages>1?<nav className="mt-4 flex items-center justify-between text-sm text-slate-300" aria-label="Páginas das dúvidas"><div>{generalPage>1?<Link className="text-[#69f0c4]" href={"/monitoria-interativa?generalPage="+(generalPage-1)+"#minhas-duvidas"}>← Anterior</Link>:null}</div><span>Página {generalPage} de {generalPages}</span><div>{generalPage<generalPages?<Link className="text-[#69f0c4]" href={"/monitoria-interativa?generalPage="+(generalPage+1)+"#minhas-duvidas"}>Próxima →</Link>:null}</div></nav>:null}
          <details className="mt-4 rounded-2xl border border-white/10 bg-[#10283d] p-5"><summary className="cursor-pointer text-sm font-bold text-[#69f0c4]">Histórico de respostas · últimas 30</summary><div className="mt-4 space-y-3">{generalAnswered.map(q=><article key={q.id} className="rounded-xl border border-white/10 p-4"><p className="text-xs font-bold text-violet-200">{q.subject_name} · {q.student_name}</p><h3 className="mt-2 font-bold">{q.title}</h3><p className="mt-2 whitespace-pre-wrap break-words text-sm text-slate-400">{q.question}</p><MediaDisplay media={generalMedia} id={q.id} side="question"/>{q.attachment_path?<QuestionAttachment name={q.attachment_name} url={attachmentUrls.get(q.attachment_path)}/>:null}<p className="mt-3 whitespace-pre-wrap break-words text-sm text-[#69f0c4]">{q.answer}</p><MediaDisplay media={generalMedia} id={q.id} side="answer"/>{q.answered_at?<p className="mt-2 text-xs text-slate-400">{dateLabel(q.answered_at)}</p>:null}</article>)}{!generalAnswered.length?<p className="text-sm text-slate-400">Nenhuma resposta registrada.</p>:null}</div></details>
        </>}
      </section>
      <section id="historico" className="mt-7 scroll-mt-24 pb-12"><h2 className="text-xl font-bold">Histórico</h2><div className="mt-4 grid gap-4 lg:grid-cols-2"><div className="rounded-2xl border border-white/10 bg-[#10283d] p-5"><h3 className="font-bold">Sessões anteriores</h3><div className="mt-4 space-y-3">{history.map(s=><article key={s.id} className="rounded-xl border border-white/10 p-3"><p className="text-sm font-bold">{s.title}</p><p className="mt-1 text-xs text-violet-200">{monitoriaAreaLabel(s.monitoring_area)}</p><p className="mt-1 text-xs text-slate-400">{dateLabel(s.starts_at)} · {s.status==="completed"?"Concluída":s.status==="cancelled"?"Cancelada":"Aguardando conclusão"}</p>{s.status==="scheduled"?<form action={completeInteractiveSession} className="mt-2"><input name="session_id" type="hidden" value={s.id}/><button className="text-xs font-bold text-[#69f0c4]">Marcar como concluída</button></form>:null}{independent?<SessionLinks session={s} subjects={subjects}/>:null}</article>)}{!history.length?<p className="text-sm text-slate-400">Sem sessões anteriores.</p>:null}</div></div>
      <div className="rounded-2xl border border-white/10 bg-[#10283d] p-5"><h3 className="font-bold">Respostas registradas</h3><div className="mt-4 space-y-2">{answered.map((q:any)=><details key={q.id} className="rounded-xl border border-white/10 p-3"><summary className="cursor-pointer text-sm font-bold">{q.profiles?.full_name||"Aluno"} · {q.sessionTitle}</summary><p className="mt-3 whitespace-pre-wrap text-sm text-slate-400">{q.question}</p>{q.topic_label&&<p className="mt-1 text-xs font-semibold">{q.topic_label}</p>}<MediaDisplay media={interactiveMedia} id={q.id} side="question"/><p className="mt-2 whitespace-pre-wrap text-sm text-[#69f0c4]">{q.answer}</p><MediaDisplay media={interactiveMedia} id={q.id} side="answer"/></details>)}{!answered.length?<p className="text-sm text-slate-400">Nenhuma resposta registrada.</p>:null}</div></div></div></section>
    </div>
  </main>;
}
