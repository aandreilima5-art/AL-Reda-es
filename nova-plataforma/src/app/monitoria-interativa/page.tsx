import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import AccountMenu from "@/components/account-menu";
import QuestionAttachment from "@/components/question-attachment";
import { signedQuestionAttachments } from "@/lib/supabase/question-attachments";
import { ProfessionalAreaSwitcher } from "@/components/professional-area-switcher";
import { answerInteractiveQuestion, createInteractiveSession, saveWeeklySchedule, completeInteractiveSession, answerGeneralQuestion } from "./actions";

const days = ["Segunda-feira","Terça-feira","Quarta-feira","Quinta-feira","Sexta-feira","Sábado","Domingo"];
const dateLabel = (v: string) => new Date(v).toLocaleString("pt-BR",{timeZone:"America/Recife",weekday:"short",day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"});
const timeLabel = (v: string) => new Date(v).toLocaleTimeString("pt-BR",{timeZone:"America/Recife",hour:"2-digit",minute:"2-digit"});
const field = "mt-1 w-full rounded-xl border border-white/10 bg-[#0a2032] px-3 py-2.5 text-sm text-white";
const button = "rounded-xl bg-[#20d6a0] px-4 py-2.5 text-sm font-bold text-[#08283a] hover:bg-[#6ce7bc]";

export default async function MonitorWorkspace({searchParams}:{searchParams:Promise<{saved?:string;answered?:string;error?:string;general?:string;generalPage?:string}>}) {
  const params = await searchParams;
  const supabase = await createSupabaseServerClient();
  const {data:{user}} = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const [{data:profile},{data:legacy},{data:monitor}] = await Promise.all([
    supabase.from("profiles").select("full_name,role").eq("id",user.id).maybeSingle(),
    supabase.from("corrector_profiles").select("profile_id").eq("profile_id",user.id).maybeSingle(),
    supabase.from("interactive_monitor_profiles").select("is_enabled").eq("profile_id",user.id).maybeSingle()
  ]);
  const independent = monitor?.is_enabled === true;
  if (!independent && (profile?.role !== "corrector" || !legacy?.profile_id)) redirect("/");
  const {error:syncError} = await supabase.rpc("sync_interactive_monitoring_weekly_sessions");
  const [{data:sessions,error:sessionsError},{data:assigned},{data:catalog},{data:schedule},{count:pendingCount},{count:answeredCount}] = await Promise.all([
    supabase.from("interactive_monitoring_sessions").select("id,title,description,starts_at,ends_at,status,interactive_monitoring_questions(id,student_id,question,status,answer,created_at,profiles:student_id(full_name))").eq("created_by",user.id).order("starts_at",{ascending:false}).limit(100),
    supabase.from("interactive_monitor_subjects").select("subject_id").eq("monitor_id",user.id),
    supabase.from("private_lesson_subjects").select("id,name").eq("is_active",true).order("name"),
    supabase.from("interactive_monitor_weekly_schedules").select("*").eq("monitor_id",user.id).maybeSingle(),
    supabase.from("interactive_monitoring_questions").select("id,interactive_monitoring_sessions!inner(created_by)",{count:"exact",head:true}).eq("interactive_monitoring_sessions.created_by",user.id).eq("status","pending"),
    supabase.from("interactive_monitoring_questions").select("id,interactive_monitoring_sessions!inner(created_by)",{count:"exact",head:true}).eq("interactive_monitoring_sessions.created_by",user.id).eq("status","answered")
  ]);
  const subjects = (catalog || []).filter(d => (assigned || []).some(a => a.subject_id === d.id));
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
  const name = profile?.full_name?.trim() || "Monitor";
  const next = upcoming[0];
  return <main className="min-h-screen bg-[#071827] text-slate-100">
    <header className="sticky top-0 z-20 border-b border-white/10 bg-[#0b2033]/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-5 py-4">
        <Link href="/profissional" className="flex items-center gap-3"><img src="/logo-redacoes.svg" alt="Redações S.A." className="h-10 w-10 rounded-xl object-contain"/><div className="font-bold">Área do monitor<p className="text-xs font-normal text-[#69f0c4]">Redações S.A.</p></div></Link>
        <ProfessionalAreaSwitcher current="monitoria"/>
        <AccountMenu compact label={name.split(/\s+/)[0]} fullName={name} email={user.email||""}/>
      </div>
    </header>
    <div className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
      <section className="overflow-hidden rounded-[2rem] border border-white/10 bg-gradient-to-br from-[#123c48] via-[#102c42] to-[#292647] p-6 sm:p-9">
        <p className="text-xs font-semibold uppercase tracking-widest text-[#69f0c4]">Meu painel</p><h1 className="mt-2 text-3xl font-black sm:text-4xl">Olá, {name.split(/\s+/)[0]}!</h1>
        <div className="mt-4 flex flex-wrap gap-2">{subjects.length ? subjects.map(d=><span key={d.id} className="rounded-full bg-[#20d6a0]/15 px-4 py-2 text-sm font-bold text-[#8af5d2]">{d.name}</span>):<span className="text-sm text-slate-300">Monitoria interativa{independent?" · Nenhuma disciplina ativa":""}</span>}</div>
      </section>
      <nav className="mt-5 flex flex-wrap gap-2 text-sm font-semibold" aria-label="Seções do painel">
        {[["agenda","Agenda semanal"],["sessoes","Próximas sessões"],["duvidas","Perguntas das sessões"],["minhas-duvidas","Minhas Dúvidas"],["historico","Histórico"]].map(([id,label])=><a key={id} href={"#"+id} className="rounded-full border border-white/10 px-4 py-2 hover:bg-white/10">{label}</a>)}
      </nav>
      {params.saved||params.answered?<p role="status" className="mt-4 rounded-xl bg-emerald-500/15 p-4 text-sm text-emerald-200">Alterações registradas com sucesso.</p>:null}
      {params.error||sessionsError||(independent&&syncError)?<p role="alert" className="mt-4 rounded-xl bg-red-500/15 p-4 text-sm text-red-200">Não foi possível concluir ou carregar parte da operação. Confira os campos e tente novamente.</p>:null}
      <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          {label:"Próxima monitoria",value:next?dateLabel(next.starts_at):"Sem sessão",detail:next?next.title:"Configure a agenda semanal",tone:"text-[#69f0c4]"},
          {label:"Perguntas pendentes",value:pendingCount??"—",detail:"Enviadas para sessões interativas",tone:"text-amber-300"},
          {label:"Minhas Dúvidas",value:generalPending??"—",detail:"Pendentes nas suas disciplinas",tone:"text-violet-300"},
          {label:"Perguntas respondidas",value:answeredCount??"—",detail:"Total de respostas registradas",tone:"text-sky-300"}
        ].map(card=><article key={card.label} className="rounded-2xl border border-white/10 bg-[#10283d] p-5"><p className="text-xs font-semibold text-slate-400">{card.label}</p><p className={"mt-3 text-2xl font-black "+card.tone}>{card.value}</p><p className="mt-2 text-xs leading-5 text-slate-400">{card.detail}</p></article>)}
      </div>
      <section id="agenda" className="mt-7 scroll-mt-24 rounded-2xl border border-white/10 bg-[#10283d] p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-xl font-bold">Agenda semanal</h2><p className="mt-1 text-sm text-slate-400">Horário fixo que se repete toda semana · horário de Recife.</p></div><span className="rounded-full bg-[#20d6a0]/10 px-3 py-1 text-xs font-bold text-[#69f0c4]">{schedule?.is_active?"Recorrente ativo":"Não configurado"}</span></div>
        <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">{days.map((day,i)=><div key={day} className={"min-h-24 rounded-xl border p-3 "+(schedule?.is_active&&schedule.weekday===i+1?"border-[#20d6a0]/60 bg-[#20d6a0]/15":"border-white/10 bg-[#0b2033]")}><p className="text-xs font-semibold text-slate-400">{day.split("-")[0]}</p>{schedule?.is_active&&schedule.weekday===i+1?<><p className="mt-2 text-lg font-bold text-[#69f0c4]">{String(schedule.starts_local).slice(0,5)}</p><p className="text-xs text-slate-200">{schedule.duration_minutes} min</p></>:<p className="mt-2 text-xs text-slate-500">Livre</p>}</div>)}</div>
        {independent&&subjects.length?<details className="mt-5 rounded-xl border border-white/10 bg-[#0b2033] p-4"><summary className="cursor-pointer text-sm font-bold text-[#69f0c4]">Editar horário recorrente</summary>
          <form action={saveWeeklySchedule} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="text-xs font-semibold text-slate-300">Disciplina<select name="subject_id" required defaultValue={schedule?.subject_id||subjects[0].id} className={field}>{subjects.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
            <label className="text-xs font-semibold text-slate-300">Dia da semana<select name="weekday" defaultValue={schedule?.weekday||1} className={field}>{days.map((d,i)=><option key={d} value={i+1}>{d}</option>)}</select></label>
            <label className="text-xs font-semibold text-slate-300">Horário<input type="time" name="starts_local" required defaultValue={schedule?.starts_local?.slice(0,5)||"19:00"} className={field}/></label>
            <label className="text-xs font-semibold text-slate-300">Duração em minutos<input name="duration_minutes" type="number" min="15" max="240" required defaultValue={schedule?.duration_minutes||60} className={field}/></label>
            <label className="text-xs font-semibold text-slate-300 sm:col-span-2">Título<input name="title" required minLength={3} maxLength={140} defaultValue={schedule?.title||"Monitoria semanal"} className={field}/></label>
            <label className="flex items-center gap-2 text-sm text-slate-300"><input type="checkbox" name="is_active" defaultChecked={schedule?.is_active??true}/> Ativar recorrência</label>
            <p className="text-xs text-slate-400 sm:col-span-2">Sessões futuras com perguntas enviadas mantêm o horário original para não prejudicar os alunos.</p>
            <div><button className={button}>Salvar agenda</button></div>
          </form></details>:<p className="mt-3 text-xs text-slate-400">A agenda recorrente fica disponível para monitores habilitados e vinculados a uma disciplina pela administração.</p>}
      </section>
      <section id="sessoes" className="mt-7 scroll-mt-24">
        <h2 className="text-xl font-bold">Próximas sessões <span className="ml-2 text-sm text-[#69f0c4]">{upcoming.length}</span></h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">{upcoming.map(s=><article key={s.id} className="rounded-2xl border border-white/10 bg-[#10283d] p-5"><p className="text-sm font-bold text-[#69f0c4]">{dateLabel(s.starts_at)} – {timeLabel(s.ends_at)}</p><h3 className="mt-2 font-bold">{s.title}</h3>{s.description?<p className="mt-1 text-sm text-slate-300">{s.description}</p>:null}<p className="mt-4 text-xs text-slate-400">{(s.interactive_monitoring_questions||[]).length} pergunta(s) recebida(s)</p></article>)}</div>
        {!upcoming.length?<p className="mt-3 rounded-xl border border-dashed border-white/15 p-5 text-sm text-slate-400">Nenhuma sessão agendada.</p>:null}
        <details className="mt-4 rounded-2xl border border-white/10 bg-[#10283d] p-5"><summary className="cursor-pointer text-sm font-bold text-[#69f0c4]">Criar sessão avulsa</summary><form action={createInteractiveSession} className="mt-4 grid gap-3 sm:grid-cols-2"><label className="text-xs text-slate-300 sm:col-span-2">Título<input name="title" required minLength={3} maxLength={140} className={field}/></label><label className="text-xs text-slate-300">Início<input name="starts_at" required type="datetime-local" className={field}/></label><label className="text-xs text-slate-300">Término<input name="ends_at" required type="datetime-local" className={field}/></label><label className="text-xs text-slate-300 sm:col-span-2">Orientações<textarea name="description" rows={3} maxLength={2000} className={field}/></label><div><button className={button}>Publicar sessão</button></div></form></details>
      </section>
      <section id="duvidas" className="mt-7 scroll-mt-24"><h2 className="text-xl font-bold">Perguntas pendentes das sessões <span className="ml-2 text-sm text-amber-300">{pendingCount??"—"}</span></h2>
        <div className="mt-4 space-y-3">{pending.map((q:any)=><article key={q.id} className="rounded-2xl border border-white/10 bg-[#10283d] p-5"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-bold">{q.profiles?.full_name||"Aluno"} · {q.sessionTitle}</p><span className="rounded-full bg-amber-300/10 px-3 py-1 text-xs font-bold text-amber-200">Pendente</span></div><p className="mt-3 whitespace-pre-wrap text-sm text-slate-200">{q.question}</p><form action={answerInteractiveQuestion} className="mt-4"><input type="hidden" name="question_id" value={q.id}/><textarea name="answer" required minLength={2} maxLength={4000} rows={3} placeholder="Escreva sua resposta ao aluno…" className={field}/><button className={"mt-2 "+button}>Registrar resposta</button></form></article>)}</div>
        {!pending.length?<p className="rounded-xl border border-dashed border-white/15 p-5 text-sm text-slate-400">Nenhuma pergunta pendente nas sessões exibidas.</p>:null}
      </section>
      <section id="minhas-duvidas" className="mt-7 scroll-mt-24">
        <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-bold">Minhas Dúvidas <span className="ml-2 text-sm text-violet-300">{generalPending??"—"}</span></h2><p className="mt-1 text-sm text-slate-400">Perguntas enviadas pelos alunos fora das sessões interativas, nas disciplinas atribuídas a você.</p></div>{independent?<span className="rounded-full bg-violet-400/10 px-3 py-1 text-xs font-bold text-violet-200">{generalHistory.count??"—"} respondidas por você</span>:null}</div>
        {params.general==="answered"?<p role="status" className="mt-4 rounded-xl bg-emerald-500/15 p-4 text-sm text-emerald-200">Resposta enviada e disponível para o aluno.</p>:params.general==="error"?<p role="alert" className="mt-4 rounded-xl bg-red-500/15 p-4 text-sm text-red-200">Não foi possível responder. A dúvida pode já ter sido respondida por outro monitor ou não estar mais disponível.</p>:null}
        {!independent?<p className="mt-4 rounded-xl border border-dashed border-white/15 p-5 text-sm text-slate-400">Solicite à administração o acesso de monitor e o vínculo com as disciplinas.</p>:generalQueue.error||generalHistory.error?<p role="alert" className="mt-4 rounded-xl bg-red-500/15 p-4 text-sm text-red-200">Não foi possível carregar a central de dúvidas.</p>:<>
          <div className="mt-4 space-y-3">{generalRows.map(q=><article key={q.id} className="rounded-2xl border border-violet-400/20 bg-[#10283d] p-5"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs font-bold text-violet-200">{q.subject_name} · {q.student_name} · {dateLabel(q.created_at)}</p><span className="rounded-full bg-amber-300/10 px-3 py-1 text-xs font-bold text-amber-200">Pendente</span></div><h3 className="mt-3 font-bold">{q.title}</h3><p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-slate-200">{q.question}</p>{q.attachment_path?<QuestionAttachment name={q.attachment_name} url={attachmentUrls.get(q.attachment_path)}/>:null}<form action={answerGeneralQuestion} className="mt-4"><input type="hidden" name="question_id" value={q.id}/><textarea name="answer" required minLength={2} maxLength={10000} rows={4} placeholder="Escreva sua explicação para o aluno…" className={field}/><button className={"mt-2 "+button}>Enviar resposta</button></form></article>)}</div>
          {!generalRows.length?<p className="mt-4 rounded-xl border border-dashed border-white/15 p-5 text-sm text-slate-400">Nenhuma dúvida pendente nesta página.</p>:null}
          {generalPages>1?<nav className="mt-4 flex items-center justify-between text-sm text-slate-300" aria-label="Páginas das dúvidas"><div>{generalPage>1?<Link className="text-[#69f0c4]" href={"/monitoria-interativa?generalPage="+(generalPage-1)+"#minhas-duvidas"}>← Anterior</Link>:null}</div><span>Página {generalPage} de {generalPages}</span><div>{generalPage<generalPages?<Link className="text-[#69f0c4]" href={"/monitoria-interativa?generalPage="+(generalPage+1)+"#minhas-duvidas"}>Próxima →</Link>:null}</div></nav>:null}
          <details className="mt-4 rounded-2xl border border-white/10 bg-[#10283d] p-5"><summary className="cursor-pointer text-sm font-bold text-[#69f0c4]">Histórico de respostas · últimas 30</summary><div className="mt-4 space-y-3">{generalAnswered.map(q=><article key={q.id} className="rounded-xl border border-white/10 p-4"><p className="text-xs font-bold text-violet-200">{q.subject_name} · {q.student_name}</p><h3 className="mt-2 font-bold">{q.title}</h3><p className="mt-2 whitespace-pre-wrap break-words text-sm text-slate-400">{q.question}</p>{q.attachment_path?<QuestionAttachment name={q.attachment_name} url={attachmentUrls.get(q.attachment_path)}/>:null}<p className="mt-3 whitespace-pre-wrap break-words text-sm text-[#69f0c4]">{q.answer}</p>{q.answered_at?<p className="mt-2 text-xs text-slate-400">{dateLabel(q.answered_at)}</p>:null}</article>)}{!generalAnswered.length?<p className="text-sm text-slate-400">Nenhuma resposta registrada.</p>:null}</div></details>
        </>}
      </section>
      <section id="historico" className="mt-7 scroll-mt-24 pb-12"><h2 className="text-xl font-bold">Histórico</h2><div className="mt-4 grid gap-4 lg:grid-cols-2"><div className="rounded-2xl border border-white/10 bg-[#10283d] p-5"><h3 className="font-bold">Sessões anteriores</h3><div className="mt-4 space-y-3">{history.map(s=><article key={s.id} className="rounded-xl border border-white/10 p-3"><p className="text-sm font-bold">{s.title}</p><p className="mt-1 text-xs text-slate-400">{dateLabel(s.starts_at)} · {s.status==="completed"?"Concluída":s.status==="cancelled"?"Cancelada":"Aguardando conclusão"}</p>{s.status==="scheduled"?<form action={completeInteractiveSession} className="mt-2"><input name="session_id" type="hidden" value={s.id}/><button className="text-xs font-bold text-[#69f0c4]">Marcar como concluída</button></form>:null}</article>)}{!history.length?<p className="text-sm text-slate-400">Sem sessões anteriores.</p>:null}</div></div>
      <div className="rounded-2xl border border-white/10 bg-[#10283d] p-5"><h3 className="font-bold">Respostas registradas</h3><div className="mt-4 space-y-2">{answered.map((q:any)=><details key={q.id} className="rounded-xl border border-white/10 p-3"><summary className="cursor-pointer text-sm font-bold">{q.profiles?.full_name||"Aluno"} · {q.sessionTitle}</summary><p className="mt-3 whitespace-pre-wrap text-sm text-slate-400">{q.question}</p><p className="mt-2 whitespace-pre-wrap text-sm text-[#69f0c4]">{q.answer}</p></details>)}{!answered.length?<p className="text-sm text-slate-400">Nenhuma resposta registrada.</p>:null}</div></div></div></section>
    </div>
  </main>;
}
