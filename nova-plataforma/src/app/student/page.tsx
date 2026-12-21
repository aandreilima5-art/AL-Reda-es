import Link from "next/link";
import EssayThemeDownloads from "@/components/essay-theme-downloads";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { updateStudentGoalStatus } from "./mentoria/actions";
import QuestionForm from "./duvidas/question-form";
import WeekSummary from "./calendario/week-summary";
import {addDays,dateKey,weekStart} from "@/lib/student-calendar/dates";
import {loadStudentCalendar} from "@/lib/student-calendar/load";

type Enrollment = {
  id: string; course_id: string; status: string; starts_at: string; ends_at: string | null;
  courses: { id: string; title: string; slug: string; description: string | null; cover_path: string | null } | null;
};

export default async function StudentDashboardPage() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  await supabase.rpc("expire_overdue_mentorship_goals");
  const { data: profile, error: profileError } = await supabase.from("profiles")
    .select("full_name,role").eq("id", user.id).single();
  if (profileError || profile?.role !== "student") redirect("/");
  const today=dateKey(),week=weekStart(today);
  const calendarPromise=loadStudentCalendar(supabase,user.id,week,addDays(week,7));
  const { count: unreadNotifications } = await supabase.from("user_notifications").select("id", { count: "exact", head: true }).eq("user_id", user.id).eq("in_app_visible", true).is("read_at", null);
  const { data: accompanimentMonitorAccess } = await supabase.from("accompaniment_monitor_profiles").select("is_enabled").eq("profile_id", user.id).maybeSingle();
  const { data: rows, error } = await supabase.from("course_enrollments")
    .select("id,course_id,status,starts_at,ends_at,courses(id,title,slug,description,cover_path)")
    .eq("student_id", user.id).eq("status", "active").order("created_at", { ascending: false });
  const [{ data: latestEssayCorrection }, { data: latestSimuladoCorrection }, { data: mentorshipEnrollment }] = await Promise.all([
    supabase.from("essay_corrections")
      .select("id,score,general_feedback,completed_at,essays!inner(id,title,student_id)")
      .eq("status", "completed").eq("essays.student_id", user.id)
      .order("completed_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("accompaniment_bookings")
      .select("id,status,monitor_feedback,score,corrected_file_path,created_at")
      .eq("student_id", user.id).eq("status", "completed")
      .not("monitor_feedback", "is", null).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("mentorship_enrollments")
      .select("id,mentorship_goals(id,title,description,due_date,status,created_at)")
      .eq("student_id", user.id).eq("status", "active")
      .order("created_at", { ascending: false }).limit(1).maybeSingle()
  ]);
  const [{data:questionSubjects,error:questionSubjectsError},{count:pendingQuestions},{count:answeredQuestions}]=await Promise.all([
    supabase.rpc("list_general_question_subjects"),
    supabase.from("student_general_questions").select("id",{count:"exact",head:true}).eq("student_id",user.id).eq("status","pending"),
    supabase.from("student_general_questions").select("id",{count:"exact",head:true}).eq("student_id",user.id).eq("status","answered")
  ]);
  const availableQuestionSubjects=(questionSubjects||[]) as {id:string;name:string}[];
  const latestGoals = [...((mentorshipEnrollment as any)?.mentorship_goals || [])]
    .sort((a: any, b: any) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime())
    .slice(0, 4);
  const [{ data: dashboardPosts, error: dashboardError },{data:weeklyMaterials}] = await Promise.all([supabase.from("dashboard_content")
    .select("id,content_type,title,body,pinned,starts_at,course_id")
    .eq("published", true)
    .order("pinned", { ascending: false })
    .order("starts_at", { ascending: false })
    .order("id"),supabase.rpc("list_student_weekly_essay_topic_materials")]);
  const posts = dashboardPosts || [];
  const weeklyTopic = posts.find(post => post.content_type === "weekly_topic");
  const currentMaterials=(weeklyMaterials||[] as {topic_id:string;prompt_id:string;support_pdf_name:string|null;answer_sheet_pdf_name:string|null}[]).find((m:{topic_id:string})=>m.topic_id===weeklyTopic?.id);
  const announcements = posts.filter(post => post.content_type === "announcement");
  const now = Date.now();
  const enrollments = ((rows || []) as unknown as Enrollment[]).filter(item =>
    new Date(item.starts_at).getTime() <= now && (!item.ends_at || new Date(item.ends_at).getTime() > now)
  );
  const name = profile.full_name?.trim() || "Estudante";
  const calendar=await calendarPromise;
  return <main className="min-h-screen bg-[#f5f6f1] text-[#20382d]">
    <header className="border-b border-[#e1e7df] bg-white"><div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-5">
      <Link href="/" className="flex items-center gap-3"><img src="/logo-redacoes.svg" alt="Redações S.A." className="h-10 w-10 rounded-full object-contain ring-1 ring-white/20" /><span className="text-sm font-semibold text-[#174638]">Área do aluno</span></Link>
      <div className="flex items-center gap-4"><Link href="/student/notificacoes" className="relative text-sm font-semibold text-[#477763]">🔔 Notificações{(unreadNotifications||0)>0?<span className="ml-1 rounded-full bg-[#174638] px-2 py-0.5 text-[10px] text-white">{unreadNotifications}</span>:null}</Link><Link href="/student/redacoes" className="text-sm font-semibold text-[#477763]">Minhas redações</Link><span className="text-sm text-[#68756d]">{name}</span></div>
    </div></header>
    <div className="mx-auto max-w-7xl px-6 py-12">
      <section className="relative isolate overflow-hidden rounded-[2rem] border border-[#20d6a0]/20 bg-[linear-gradient(120deg,#102d49_0%,#102b43_55%,#30264d_100%)] p-7 shadow-[0_24px_70px_rgba(0,0,0,.24)] sm:p-10">
        <div className="pointer-events-none absolute -right-16 -top-24 -z-10 h-72 w-72 rounded-full bg-[#20d6a0]/15 blur-3xl"/>
        <div className="pointer-events-none absolute -bottom-24 right-1/3 -z-10 h-64 w-64 rounded-full bg-[#a78bfa]/20 blur-3xl"/>
        <div className="relative max-w-3xl">
          <p className="text-[11px] font-bold uppercase tracking-[.24em] text-[#69f0c4]">Sua jornada de aprendizagem</p>
          <h1 className="mt-3 text-3xl font-black tracking-tight text-white sm:text-4xl">Olá, {name}.</h1>
          <p className="mt-3 max-w-xl text-sm leading-7 text-slate-300">Seu próximo passo começa aqui. Acesse seus cursos, acompanhe suas aulas e evolua na sua preparação.</p>
          <div className="mt-6 flex flex-wrap gap-2 text-xs font-semibold text-slate-200"><span className="rounded-full border border-white/15 bg-white/[.06] px-3 py-2">✦ Ambiente de aprendizagem</span><span className="rounded-full border border-white/15 bg-white/[.06] px-3 py-2">Acompanhe seu progresso</span></div>
        </div>
      </section>
      <div className="mt-5 flex flex-wrap gap-3"><Link href="/student/mentoria" className="inline-flex rounded-xl border border-[#a78bfa]/40 bg-[#a78bfa]/10 px-4 py-2.5 text-sm font-semibold text-[#c4b5fd]">Minha mentoria</Link><Link href="/student/redacoes" className="inline-flex rounded-xl bg-[#174638] px-4 py-2.5 text-sm font-semibold text-white">Enviar ou acompanhar redações</Link><Link href="/student/aulas" className="inline-flex rounded-xl border border-[#cbd8cd] bg-white px-4 py-2.5 text-sm font-semibold text-[#174638]">Contratar aula particular</Link><Link href="/student/monitoria" className="inline-flex rounded-xl border border-[#cbd8cd] bg-white px-4 py-2.5 text-sm font-semibold text-[#174638]">Agendar monitoria de redação</Link><Link href="/student/monitoria-interativa" className="inline-flex rounded-xl border border-[#d8c9ec] bg-[#f5f0fb] px-4 py-2.5 text-sm font-semibold text-[#7656a8]">Monitoria</Link><Link href="/student/acompanhamento" className="inline-flex rounded-xl border border-[#cbd8cd] bg-white px-4 py-2.5 text-sm font-semibold text-[#174638]">Acompanhamento de simulados</Link>{accompanimentMonitorAccess?<Link href="/acompanhamento-monitor" className="inline-flex rounded-xl border border-[#b9cbbd] bg-[#edf2ec] px-4 py-2.5 text-sm font-semibold text-[#315e49]">Painel do monitor de simulados</Link>:null}<Link href="/planos" className="inline-flex rounded-xl border border-[#cbd8cd] bg-white px-4 py-2.5 text-sm font-semibold text-[#174638]">Ver planos e comprar créditos</Link></div>
      <section className="mt-8">
        <div className="mb-4"><p className="text-[11px] font-bold uppercase tracking-[.2em] text-[#9fc0cf]">Acompanhamento</p><h2 className="mt-1 text-2xl font-bold text-white">Meu desempenho</h2><p className="mt-1 text-sm text-slate-400">Suas devolutivas mais recentes e o que merece sua atenção agora.</p></div>
        <div className="grid gap-4 lg:grid-cols-3">
          <article className="rsa-student-performance-card rsa-student-essay-card relative overflow-hidden rounded-2xl border border-[#a78bfa]/50 bg-[#30204f] p-5 shadow-[0_16px_36px_rgba(30,12,65,.28)] before:absolute before:inset-x-0 before:top-0 before:h-1 before:bg-gradient-to-r before:from-[#a78bfa] before:to-[#e9a8ff]">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#e0caff]">Última redação corrigida</p>
            {latestEssayCorrection ? <><div className="mt-3 rounded-xl border border-[#c4a5ff]/35 bg-[#211638] px-4 py-3"><p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#cbb3ff]">Sua nota mais recente</p><p className="mt-1 text-5xl font-black tracking-tight text-white">{latestEssayCorrection.score ?? "—"}<span className="ml-2 text-sm font-semibold text-[#d8c8f5]">/ 1000</span></p></div><p className="mt-1 text-sm text-slate-300">{(latestEssayCorrection.essays as any)?.title || "Redação"}</p>{latestEssayCorrection.general_feedback ? <p className="mt-3 line-clamp-4 whitespace-pre-wrap text-sm leading-6 text-slate-400">{latestEssayCorrection.general_feedback}</p> : null}<p className="mt-3 text-xs text-slate-500">{latestEssayCorrection.completed_at ? new Date(latestEssayCorrection.completed_at).toLocaleDateString("pt-BR", {timeZone:"America/Recife"}) : ""}</p></> : <p className="mt-3 text-sm text-slate-400">Sua primeira correção aparecerá aqui.</p>}
            <Link href="/student/redacoes" className="mt-4 inline-flex text-sm font-semibold text-[#a9cad8]">Ver redações →</Link>
          </article>
          <article className="rsa-student-performance-card rsa-student-goals-card rounded-2xl border border-[#a78bfa]/25 bg-[#292444] p-5 shadow-[0_12px_30px_rgba(0,0,0,.16)]">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#e0caff]">Metas da mentoria</p>
            {latestGoals.length ? <ul className="mt-3 space-y-3">{latestGoals.map((goal:any)=><li key={goal.id} className="rounded-xl border border-[#b99aff]/20 bg-[#24183d] p-3"><div className="flex items-start gap-3"><form action={updateStudentGoalStatus}><input type="hidden" name="goal_id" value={goal.id}/><input type="hidden" name="status" value={goal.status==="completed"?"pending":"completed"}/><button type="submit" aria-label={goal.status==="completed"?"Reabrir meta":"Marcar meta como concluída"} className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border text-xs font-black ${goal.status==="completed"?"border-[#c4a5ff] bg-[#a78bfa] text-[#201333]":"border-[#c4a5ff]/60 bg-transparent text-transparent hover:bg-[#a78bfa]/20"}`}>✓</button></form><div className="min-w-0 flex-1"><p className={`text-sm font-semibold ${goal.status==="completed"?"text-[#cbb8e8] line-through":"text-white"}`}>{goal.title}</p>{goal.description ? <p className="mt-1 text-xs leading-5 text-[#c4b6d9]">{goal.description}</p> : null}<p className="mt-1 text-[11px] font-semibold text-[#d4bfff]">{goal.status==="completed"?"Concluída":goal.status==="not_completed"?"Não cumprida":goal.status==="in_progress"?"Em andamento":"Pendente"}{goal.due_date ? " · Prazo: "+new Date(goal.due_date+"T12:00:00").toLocaleDateString("pt-BR") : ""}</p></div></div></li>)}</ul> : <p className="mt-3 text-sm text-slate-400">As metas definidas pelo mentor aparecerão aqui.</p>}
            <Link href="/student/mentoria" className="mt-4 inline-flex text-sm font-semibold text-[#a9cad8]">Acompanhar mentoria →</Link>
          </article>
          <article className="rsa-student-performance-card rsa-student-simulado-card rounded-2xl border border-[#a78bfa]/25 bg-[#292444] p-5 shadow-[0_12px_30px_rgba(0,0,0,.16)]">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#e0caff]">Último simulado corrigido</p>
            {latestSimuladoCorrection ? <><p className="mt-3 text-sm font-semibold text-white">Resultado do seu simulado</p>{latestSimuladoCorrection.score !== null && latestSimuladoCorrection.score !== undefined ? <div className="mt-3 rounded-xl border border-[#c4a5ff]/40 bg-[#211638] p-4"><p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#cbb3ff]">Nota alcançada</p><p className="mt-1 text-5xl font-black tracking-tight text-white">{latestSimuladoCorrection.score}<span className="ml-2 text-sm font-semibold text-[#d8c8f5]">/ 1000</span></p></div> : <p className="mt-2 text-xs text-[#d8c8f5]">O monitor ainda não registrou uma nota numérica.</p>}<div className="mt-3 rounded-xl border border-[#c4a5ff]/35 bg-[#211638] p-4"><p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#cbb3ff]">Devolutiva do monitor</p><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-white">{latestSimuladoCorrection.monitor_feedback}</p></div><p className="mt-3 text-xs text-slate-500">{new Date(latestSimuladoCorrection.created_at).toLocaleDateString("pt-BR",{timeZone:"America/Recife"})}</p></> : <p className="mt-3 text-sm text-slate-400">Quando houver uma correção de simulado, ela aparecerá aqui.</p>}
            <Link href="/student/acompanhamento" className="mt-4 inline-flex text-sm font-semibold text-[#a9cad8]">Ver acompanhamento →</Link>
          </article>
        </div>
      </section>
      {dashboardError ? <p className="mt-8 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">Não foi possível carregar os avisos e o tema da semana.</p> : null}
      {weeklyTopic ? <section className="mt-8 overflow-hidden rounded-2xl border border-[#cbd8cd] bg-white">
        <div className="bg-[#174638] px-6 py-4 text-[#f3f1e9]"><p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#c8d9ce]">Proposta em destaque</p><h2 className="mt-1 text-xl font-semibold">Tema da semana</h2></div>
        <div className="p-6"><h3 className="text-xl font-semibold text-[#174638]">{weeklyTopic.title}</h3><p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-[#53645a]">{weeklyTopic.body}</p>{currentMaterials&&<EssayThemeDownloads themeId={currentMaterials.prompt_id} supportName={currentMaterials.support_pdf_name} sheetName={currentMaterials.answer_sheet_pdf_name}/>}</div>
      </section> : null}
      {announcements.length > 0 ? <section className="mt-8"><div className="mb-4 flex items-center justify-between"><h2 className="text-xl font-semibold text-[#174638]">Quadro de avisos</h2><span className="text-xs text-[#7b887f]">{announcements.length} comunicado(s)</span></div><div className="grid gap-3 md:grid-cols-2">{announcements.map(post => <article key={post.id} className={post.pinned ? "rounded-2xl border border-[#b7cbbb] bg-[#eef4ee] p-5" : "rounded-2xl border border-[#e1e7df] bg-white p-5"}><div className="flex items-center gap-2"><span className="text-xs font-semibold uppercase tracking-[0.12em] text-[#668173]">Comunicado</span>{post.pinned ? <span className="rounded-full bg-white px-2 py-1 text-[10px] font-semibold text-[#477763]">Importante</span> : null}</div><h3 className="mt-2 font-semibold text-[#174638]">{post.title}</h3><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[#53645a]">{post.body}</p></article>)}</div></section> : null}
      {error ? <p className="mt-8 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">Não foi possível carregar suas matrículas: {error.message}</p> :
      enrollments.length === 0 ? <div className="mt-8 rounded-2xl border border-dashed border-[#cbd8cd] bg-white p-10 text-center"><h2 className="font-semibold text-[#174638]">Você ainda não possui cursos ativos</h2><p className="mt-2 text-sm text-[#68756d]">Quando o administrador liberar sua matrícula, o curso aparecerá aqui.</p></div> :
      <section className="mt-10">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3"><div><p className="text-[11px] font-bold uppercase tracking-[.2em] text-[#a78bfa]">Sua biblioteca</p><h2 className="mt-2 text-2xl font-bold text-white">Meus cursos</h2><p className="mt-1 text-sm text-slate-400">Continue de onde parou e mantenha o ritmo.</p></div><span className="rounded-full border border-[#20d6a0]/25 bg-[#20d6a0]/10 px-3 py-1.5 text-xs font-semibold text-[#69f0c4]">{enrollments.length} curso(s) ativo(s)</span></div>
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">{enrollments.filter(item => item.courses).map((item,index) => <article key={item.id} className="group overflow-hidden rounded-[1.6rem] border border-white/10 bg-[#102b43] shadow-[0_18px_48px_rgba(0,0,0,.22)] transition duration-300 hover:-translate-y-1 hover:border-[#20d6a0]/40">
          <div className="relative h-52 overflow-hidden bg-[linear-gradient(135deg,#123c58,#172b4b_55%,#46365f)]">
            {item.courses!.cover_path ? <img src={supabase.storage.from("platform-visuals").getPublicUrl(item.courses!.cover_path).data.publicUrl} alt={`Capa de ${item.courses!.title}`} className="h-full w-full object-cover transition duration-500 group-hover:scale-105" /> : <div className="absolute inset-0 flex items-center justify-center"><span className="text-6xl font-black text-white/15">0{index+1}</span></div>}
            <div className="absolute inset-0 bg-gradient-to-t from-[#081d30]/95 via-[#081d30]/10 to-transparent"/>
            <span className="absolute left-4 top-4 rounded-full border border-[#69f0c4]/30 bg-[#08263a]/80 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[.15em] text-[#8af2d1] backdrop-blur">● Matrícula ativa</span>
            <div className="absolute bottom-4 left-5 right-5"><p className="text-[10px] font-bold uppercase tracking-[.2em] text-[#9fead4]">Redações S.A. • Curso</p><h3 className="mt-1 text-2xl font-black text-white">{item.courses!.title}</h3></div>
          </div>
          <div className="p-5"><p className="min-h-12 text-sm leading-6 text-slate-300">{item.courses!.description || "Acesse aulas, materiais e conteúdos preparados para sua jornada."}</p><div className="mt-4 flex items-center justify-between border-t border-white/10 pt-4"><span className="text-xs text-slate-400">Acesso desde {new Date(item.starts_at).toLocaleDateString("pt-BR", { timeZone: "America/Recife" })}</span><Link href={`/student/cursos/${item.course_id}`} className="inline-flex items-center gap-2 rounded-xl bg-[#20d6a0] px-4 py-2.5 text-xs font-extrabold text-[#06283a] transition hover:bg-[#69f0c4]">Entrar no curso <span aria-hidden>→</span></Link></div></div>
        </article>)}</div>
      </section>}
      <WeekSummary data={calendar} today={today}/>
      <section className="mt-10 overflow-hidden rounded-[1.75rem] border border-[#20d6a0]/30 bg-[#10283d] text-white shadow-[0_16px_40px_rgba(7,24,39,.20)]">
        <div className="grid md:grid-cols-[minmax(220px,0.85fr)_minmax(0,1.6fr)]">
          <div className="relative flex flex-col justify-between gap-5 bg-gradient-to-br from-[#174638] via-[#123c48] to-[#112a40] p-5 sm:p-7">
            <div><div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-[#69f0c4]/30 bg-[#20d6a0]/15 text-[#69f0c4]"><svg viewBox="0 0 24 24" width="27" height="27" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M20 11.5a8 8 0 0 1-8 8H8l-4 2v-5a8 8 0 1 1 16-5Z"/><path d="M9.75 9a2.25 2.25 0 1 1 3.4 1.93c-.9.55-1.15.73-1.15 1.57M12 15.5v.1" strokeLinecap="round"/></svg></div>
            <h2 className="text-2xl font-black">Minhas Dúvidas</h2><p className="mt-2 max-w-sm text-sm leading-6 text-slate-300">Pergunte aos monitores e acompanhe suas respostas.</p></div>
            <div className="grid grid-cols-2 gap-2"><Link href="/student/duvidas?status=pending" className="rounded-xl border border-white/10 bg-white/5 p-3 hover:bg-white/10"><p className="text-2xl font-black text-amber-200">{pendingQuestions??"—"}</p><p className="mt-1 text-xs text-slate-300">Pendentes</p></Link><Link href="/student/duvidas?status=answered" className="rounded-xl border border-white/10 bg-white/5 p-3 hover:bg-white/10"><p className="text-2xl font-black text-[#69f0c4]">{answeredQuestions??"—"}</p><p className="mt-1 text-xs text-slate-300">Respondidas</p></Link></div>
            <Link href="/student/duvidas" className="text-sm font-bold text-[#69f0c4] hover:underline">Ver todas as minhas dúvidas →</Link>
          </div>
          <div className="p-5 sm:p-7">{questionSubjectsError?<p role="alert" className="mb-3 text-xs text-red-200">Não foi possível carregar as disciplinas disponíveis.</p>:null}<QuestionForm subjects={availableQuestionSubjects} compact/></div>
        </div>
      </section>
    </div>
  </main>;
}