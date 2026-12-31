import {BookOpen,Layers,ArrowRight} from "lucide-react";
import { getRequestRoleProfile } from "@/lib/workspace-context";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";
import { markLessonCompleted } from "./actions";
import StudentCourseModule from "./StudentCourseModule";

type Module = { subject_id:string|null;content_category:string; id: string; title: string; description: string | null; sort_order: number };
type Lesson = { id: string; module_id: string; title: string; description: string | null; kind: string; content: string | null; external_url: string | null; duration_seconds: number | null; sort_order: number };
type Material = { id: string; title: string; description: string | null; lesson_id: string | null;subject_id:string|null; storage_path: string | null; external_url: string | null; mime_type: string | null; file_size_bytes: number | null };

function googleEmbedUrl(raw: string | null) {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    const host = url.hostname.toLowerCase();
    if (!host.endsWith("google.com") && !host.endsWith("googleusercontent.com")) return null;
    const match = url.pathname.match(/\/d\/([a-zA-Z0-9_-]+)/);
    const id = match?.[1] || url.searchParams.get("id");
    if (host === "drive.google.com" && id) return "https://drive.google.com/file/d/" + id + "/preview";
    if (host === "docs.google.com" && id) {
      const type = url.pathname.split("/")[1];
      if (["document", "spreadsheets", "presentation", "drawings"].includes(type)) return "https://docs.google.com/" + type + "/d/" + id + "/preview";
    }
    return null;
  } catch { return null; }
}

type LiveClass = { id: string; title: string; description: string | null; lesson_id: string | null;subject_id:string|null; meeting_url: string; starts_at: string; ends_at: string | null };

export default async function StudentCoursePage({ params,searchParams }: { params: Promise<{ courseId: string }>;searchParams:Promise<{disciplina?:string;secao?:string}> }) {
 const query=await searchParams;
  const { courseId } = await params;
  const supabase = await createSupabaseServerClient();
  const user=await getRequestUser();
  if (!user) redirect("/login");
  const profile=await getRequestRoleProfile(user.id);
  if (profile?.role !== "student") redirect("/");
  const now = new Date().toISOString();
  const { data: enrollment } = await supabase.from("course_enrollments").select("id,starts_at,ends_at")
    .eq("course_id", courseId).eq("student_id", user.id).eq("status", "active")
    .lte("starts_at", now).or(`ends_at.is.null,ends_at.gt.${now}`).maybeSingle();
  if (!enrollment) notFound();
  const { data: course, error: courseError } = await supabase.from("courses")
    .select("id,title,description,cover_path").eq("id", courseId).single();
  if (courseError || !course) notFound();
  const {data:subjectRows,error:subjectError}=await supabase.from("course_subjects").select("id,title,area,description,color,sort_order").eq("course_id",courseId).eq("status","published").order("sort_order");
  const subjects=(subjectRows||[]) as {id:string;title:string;area:string;description:string;color:string;sort_order:number}[];
  const selected=subjects.find(s=>s.id===query.disciplina);
  const general=query.disciplina==="geral";
  const categories=[["lessons","Aulas e gravações"],["materials","Materiais"],["questions","Principais dúvidas"],["announcements","Avisos"],["activities","Atividades e exercícios"]];
  const section=categories.find(([id])=>id===query.secao)?.[0];
  const { data: moduleRows, error: moduleError } = await supabase.from("course_modules")
    .select("id,title,description,sort_order,subject_id,content_category").eq("course_id", courseId).eq("status", "published").order("sort_order");
  const modules = (moduleRows || []) as Module[];
  const moduleIds = modules.map(item => item.id);
  const [{ data: lessonRows, error: lessonError }, { data: materialRows, error: materialError },
    { data: liveRows, error: liveError }, { data: progressRows, error: progressError }] = await Promise.all([
      moduleIds.length ? supabase.from("course_lessons").select("id,module_id,title,description,kind,content,external_url,duration_seconds,sort_order")
        .in("module_id", moduleIds).eq("status", "published").order("sort_order") : Promise.resolve({ data: [], error: null }),
      supabase.from("course_materials").select("id,title,description,lesson_id,subject_id,storage_path,external_url,mime_type,file_size_bytes")
        .eq("course_id", courseId).eq("status", "published").order("created_at"),
      supabase.from("live_classes").select("id,title,description,lesson_id,subject_id,meeting_url,starts_at,ends_at")
        .eq("course_id", courseId).eq("status", "published").gte("starts_at", new Date(Date.now() - 86400000).toISOString()).order("starts_at"),
      supabase.from("lesson_progress").select("lesson_id,completed_at").eq("student_id", user.id)
    ]);
  const lessons = (lessonRows || []) as Lesson[];
  const materials = (materialRows || []) as Material[];
  const liveClasses = (liveRows || []) as LiveClass[];
  const completed = new Set((progressRows || []).filter(row => row.completed_at).map(row => row.lesson_id));
  const signedMaterials = await Promise.all(materials.map(async material => {
    if (!material.storage_path) return { ...material, signedUrl: null as string | null };
    const { data } = await supabase.storage.from("course-materials").createSignedUrl(material.storage_path, 3600);
    return { ...material, signedUrl: data?.signedUrl || null };
  }));
  const coverUrl = course.cover_path ? supabase.storage.from("platform-visuals").getPublicUrl(course.cover_path).data.publicUrl : null;
  const totalLessons = lessons.length;
  const completedLessons = lessons.filter(item => completed.has(item.id)).length;
  const progressPercent = totalLessons ? Math.round(completedLessons / totalLessons * 100) : 0;
  const visibleModules=modules.filter(m=>(selected?m.subject_id===selected.id:general||subjects.length>0?!m.subject_id:true)&&(!section||m.content_category===section));
  const belongs=(subject:string|null,lessonId:string|null)=>{
   const actual=lessonId?modules.find(m=>m.id===lessons.find(l=>l.id===lessonId)?.module_id)?.subject_id:subject;
   return selected?actual===selected.id:general||subjects.length>0?!actual:true;
  };
  const visibleMaterials=signedMaterials.filter(m=>belongs(m.subject_id,m.lesson_id));
  const visibleLiveClasses=liveClasses.filter(m=>belongs(m.subject_id,m.lesson_id));
  const errors = [subjectError,moduleError, lessonError, materialError, liveError, progressError].filter(Boolean);
  return <main className="min-h-screen bg-[var(--rsa-bg)] text-[var(--rsa-text)]">
    <header className="border-b border-[#e1e7df] bg-white"><div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
      <Link href="/student" className="text-sm font-semibold text-[#174638]">← Meus cursos</Link><span className="text-sm text-[#68756d]">Área do aluno</span>
    </div></header>
    <div className="mx-auto max-w-6xl px-6 py-10">
      <section className="relative isolate mt-2 overflow-hidden rounded-[2rem] border border-white/10 bg-[#102b43] shadow-[0_24px_70px_rgba(0,0,0,.28)]">
        <div className="absolute inset-0 -z-10 bg-[radial-gradient(circle_at_85%_15%,rgba(167,139,250,.28),transparent_32%),linear-gradient(115deg,#102d49,#0b2238_65%,#252347)]"/>
        {coverUrl ? <img src={coverUrl} alt={`Capa de ${course.title}`} className="absolute inset-0 -z-10 h-full w-full object-cover opacity-35"/> : null}
        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-[#081d30]/95 via-[#081d30]/75 to-[#081d30]/30"/>
        <div className="grid gap-8 p-7 sm:p-10 lg:grid-cols-[1fr_280px] lg:items-end">
          <div data-rsa-page-title="course"><p className="text-[11px] font-bold uppercase tracking-[.24em] text-[#69f0c4]">Sua sala de estudos</p><h1 className="mt-3 text-3xl font-black tracking-tight text-white sm:text-5xl">{course.title}</h1>{course.description ? <p className="mt-4 max-w-2xl text-sm leading-7 text-slate-200">{course.description}</p> : null}<div className="mt-6 flex flex-wrap gap-2"><span className="rounded-full border border-white/15 bg-white/[.07] px-3 py-2 text-xs font-semibold text-slate-200">✦ Conteúdo exclusivo</span><span className="rounded-full border border-white/15 bg-white/[.07] px-3 py-2 text-xs font-semibold text-slate-200">{modules.length} módulo(s)</span><span className="rounded-full border border-white/15 bg-white/[.07] px-3 py-2 text-xs font-semibold text-slate-200">{totalLessons} aula(s)</span></div></div>
          <div className="rounded-2xl border border-white/15 bg-[#071b2d]/75 p-5 backdrop-blur"><div className="flex items-end justify-between"><div><p className="text-[10px] font-bold uppercase tracking-[.18em] text-slate-400">Seu progresso</p><p className="mt-1 text-4xl font-black text-white">{progressPercent}<span className="text-xl text-[#69f0c4]">%</span></p></div><div className="text-right"><p className="text-xs font-semibold text-[#69f0c4]">{completedLessons}/{totalLessons}</p><p className="text-[10px] text-slate-400">aulas concluídas</p></div></div><div className="mt-4 h-2.5 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-gradient-to-r from-[#20d6a0] to-[#a78bfa] shadow-[0_0_18px_rgba(32,214,160,.35)]" style={{ width: `${progressPercent}%` }}/></div><p className="mt-3 text-[11px] text-slate-400">{progressPercent===100 ? "Parabéns! Você concluiu todo o conteúdo." : "Continue avançando no seu ritmo."}</p></div>
        </div>
      </section>
      {errors.length ? <p className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">Algumas informações não puderam ser carregadas. Atualize a página ou contate o suporte.</p> : null}
      {subjects.length>0&&<section className="mt-8"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-2xl font-bold">Disciplinas</h2>{selected&&<Link className="text-sm font-semibold text-[var(--rsa-link)]" href={"?disciplina=geral"}>Ver conteúdo geral</Link>}</div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{subjects.map(s=>{const ids=modules.filter(m=>m.subject_id===s.id).map(m=>m.id);const ls=lessons.filter(l=>ids.includes(l.module_id));const done=ls.filter(l=>completed.has(l.id)).length;const pc=ls.length?Math.round(done/ls.length*100):0;return <Link key={s.id} href={"?disciplina="+s.id+"#conteudo"} aria-current={selected?.id===s.id?"page":undefined} className={"rounded-2xl border p-5 bg-[var(--rsa-surface)] transition hover:border-[var(--rsa-link)] "+(selected?.id===s.id?"ring-2 ring-[var(--rsa-link)]":"border-[var(--rsa-line)]")}><div className="flex justify-between items-start"><span className="rounded-xl p-3 text-white" style={{background:s.color}}><BookOpen size={22}/></span><ArrowRight size={18}/></div><p className="mt-3 text-xs opacity-65">{s.area}</p><h3 className="text-lg font-bold">{s.title}</h3>{s.description&&<p className="mt-1 text-sm opacity-75 line-clamp-2">{s.description}</p>}<p className="mt-3 text-xs opacity-75">{ids.length} módulo(s) · {done}/{ls.length} aulas</p><div className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--rsa-line)]"><div className="h-full rounded-full" style={{width:pc+"%",background:s.color}}/></div></Link>})}
        <Link href="?disciplina=geral#conteudo" className="rounded-2xl border border-[var(--rsa-line)] bg-[var(--rsa-surface)] p-5"><Layers size={24}/><h3 className="mt-3 text-lg font-bold">Conteúdo geral</h3><p className="mt-2 text-sm opacity-75">Módulos e materiais sem disciplina.</p></Link></div></section>}
      <section id="conteudo" className="rsa-course-curriculum mt-10 space-y-5 scroll-mt-20"><div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-[11px] font-bold uppercase tracking-[.2em] text-[#a78bfa]">Trilha de aprendizagem</p><h2 className="mt-2 text-2xl font-bold text-[#20382d]">{selected?.title||"Conteúdo geral"}</h2></div><span className="text-xs text-slate-400">{completedLessons} de {totalLessons} aulas finalizadas</span></div>
        <nav className="flex flex-wrap gap-2"><Link href={"?disciplina="+(selected?.id||"geral")+"#conteudo"} className="rounded-full border border-[var(--rsa-line)] px-3 py-2 text-sm">Todos</Link>{categories.map(([key,label])=><Link key={key} href={"?disciplina="+(selected?.id||"geral")+"&secao="+key+"#conteudo"} className={"rounded-full border border-[var(--rsa-line)] px-3 py-2 text-sm "+(section===key?"rsa-action":"")}>{label}</Link>)}</nav>
        {visibleModules.length === 0 ? <p className="rounded-xl border border-dashed border-[#cbd8cd] p-8 text-sm text-[#68756d]">Ainda não há conteúdo publicado neste curso.</p> : visibleModules.map(module => {
          const moduleLessons = lessons.filter(item => item.module_id === module.id);
          return <StudentCourseModule key={module.id} title={module.title} description={module.description} count={moduleLessons.length} initiallyOpen={visibleModules[0]?.id === module.id}>
            {moduleLessons.map(lesson => <details key={lesson.id} className="rsa-course-lesson group overflow-hidden rounded-xl border border-[#a78bfa]/25 bg-[#211f3b] transition open:border-[#a78bfa]/45">
              <summary className="flex cursor-pointer list-none flex-wrap items-center gap-3 px-4 py-4 text-white marker:hidden [&::-webkit-details-marker]:hidden">
                <span aria-hidden="true" className="text-lg text-[#c4b5fd]">▣</span>
                <span className="min-w-0 flex-1"><span className="block font-semibold">{lesson.sort_order + 1}. {lesson.title}</span><span className="mt-1 inline-flex rounded-full border border-[#a78bfa]/25 bg-[#a78bfa]/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-[#d5c8ff]">{lesson.kind === "video" ? "Vídeo" : lesson.kind === "text" ? "Texto" : lesson.kind === "live" ? "Aula ao vivo" : "Conteúdo externo"}{lesson.duration_seconds ? ` · ${Math.ceil(lesson.duration_seconds / 60)} min` : ""}</span></span>
                {completed.has(lesson.id) ? <span className="rounded-md border border-[#69c9ad]/30 bg-[#69c9ad]/10 px-3 py-2 text-xs font-bold text-[#9de2ce]">Concluída</span> : null}
                <span aria-hidden="true" className="ml-1 text-sm text-[#c4b5fd] transition group-open:rotate-90">▸</span>
              </summary>
              <div className="border-t border-[#a78bfa]/20 px-4 py-4">
                {lesson.description ? <p className="text-sm leading-6 text-slate-300">{lesson.description}</p> : null}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3">{completed.has(lesson.id) ? <span className="text-xs font-semibold text-[#9de2ce]">Aula concluída</span> : <form action={markLessonCompleted}><input type="hidden" name="course_id" value={courseId}/><input type="hidden" name="lesson_id" value={lesson.id}/><button className="rsa-course-complete-button rounded-md border px-3 py-2 text-xs font-semibold transition">Marcar como concluída</button></form>}</div>
                {lesson.content ? <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-300">{lesson.content}</p> : null}
                {lesson.external_url ? <div className="rsa-course-resource mt-4 overflow-hidden rounded-lg border border-white/10 bg-[#111b32]">{googleEmbedUrl(lesson.external_url) ? <><div className="flex items-center justify-between px-4 py-3"><span className="rsa-course-resource-title text-xs font-semibold">Conteúdo integrado do Google Drive</span><a href={lesson.external_url} target="_blank" rel="noreferrer" className="rsa-course-resource-link text-xs font-semibold underline">Abrir em nova aba</a></div><iframe src={googleEmbedUrl(lesson.external_url)!} title={lesson.title} className="aspect-video w-full" allow="autoplay" allowFullScreen/></> : <a href={lesson.external_url} target="_blank" rel="noreferrer" className="rsa-course-resource-link block p-4 text-sm font-semibold underline">Abrir conteúdo externo</a>}</div> : null}
                {signedMaterials.filter(m => m.lesson_id === lesson.id).map(m => { const embed = googleEmbedUrl(m.external_url); const fileUrl = m.signedUrl || m.external_url; return <div key={m.id} className="rsa-course-resource mt-4 overflow-hidden rounded-lg border border-white/10 bg-[#111b32] p-4"><p className="rsa-course-resource-title text-sm font-semibold">{m.title}</p>{m.description ? <p className="mt-1 text-xs">{m.description}</p> : null}{embed ? <><iframe src={embed} title={m.title} className="mt-3 aspect-video w-full rounded-lg" allow="autoplay" allowFullScreen/><a href={m.external_url!} target="_blank" rel="noreferrer" className="rsa-course-resource-link mt-2 inline-block text-xs font-semibold underline">Abrir no Google Drive</a></> : fileUrl ? <a href={fileUrl} target="_blank" rel="noreferrer" className="rsa-course-resource-link mt-2 inline-block text-xs font-semibold underline">Abrir material</a> : <p className="mt-1 text-xs text-amber-400">Arquivo temporariamente indisponível.</p>}</div>})}
              </div>
            </details>)}
          </StudentCourseModule>;
        })}
      </section>
      {visibleMaterials.some(m => !m.lesson_id) ? <section className="mt-8 rounded-[1.5rem] border border-[#20d6a0]/20 bg-[linear-gradient(130deg,#102f49,#10253d)] p-6"><div className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#20d6a0]/10 text-lg text-[#69f0c4]">▤</span><div><p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#69f0c4]">Biblioteca de apoio</p><h2 className="text-lg font-bold text-white">Materiais gerais</h2></div></div>
        {visibleMaterials.filter(m => !m.lesson_id).map(m => { const embed = googleEmbedUrl(m.external_url); const fileUrl = m.signedUrl || m.external_url; return <div key={m.id} className="mt-4 rounded-xl border border-white/10 bg-[#081f33]/80 p-4"><p className="text-sm font-semibold text-white">{m.title}</p>{m.description ? <p className="mt-1 text-xs text-slate-400">{m.description}</p> : null}{embed ? <><iframe src={embed} title={m.title} className="mt-3 aspect-video w-full rounded-lg" allow="autoplay" allowFullScreen/><a href={m.external_url!} target="_blank" rel="noreferrer" className="mt-2 inline-block text-xs font-semibold text-[#69f0c4] underline">Abrir no Google Drive</a></> : fileUrl ? <a href={fileUrl} target="_blank" rel="noreferrer" className="mt-2 inline-block text-xs font-semibold text-[#69f0c4] underline">Abrir material</a> : <p className="text-xs text-amber-400">Arquivo temporariamente indisponível.</p>}</div>})}
      </section> : null}
      {visibleLiveClasses.length ? <section className="mt-8 rounded-[1.5rem] border border-[#a78bfa]/25 bg-[linear-gradient(130deg,#172c49,#252347)] p-6"><div className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#a78bfa]/15 text-lg text-[#c4b5fd]">◷</span><div><p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#c4b5fd]">Encontros programados</p><h2 className="text-lg font-bold text-white">Próximas aulas ao vivo</h2></div></div>
        {visibleLiveClasses.map(item => <div key={item.id} className="mt-4 border-t border-[#edf0eb] pt-4"><h3 className="font-medium">{item.title}</h3><p className="mt-1 text-xs text-[#68756d]">{new Date(item.starts_at).toLocaleString("pt-BR", { dateStyle: "full", timeStyle: "short", timeZone: "America/Recife" })}</p>{item.description ? <p className="mt-1 text-sm text-[#68756d]">{item.description}</p> : null}<a href={item.meeting_url} target="_blank" rel="noreferrer" className="mt-2 inline-block rounded-lg bg-[#174638] px-4 py-2 text-xs font-semibold text-white">Entrar na aula</a></div>)}
      </section> : null}
    </div>
  </main>;
}
