import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { markLessonCompleted } from "./actions";

type Module = { id: string; title: string; description: string | null; sort_order: number };
type Lesson = { id: string; module_id: string; title: string; description: string | null; kind: string; content: string | null; external_url: string | null; duration_seconds: number | null; sort_order: number };
type Material = { id: string; title: string; description: string | null; lesson_id: string | null; storage_path: string | null; external_url: string | null; mime_type: string | null; file_size_bytes: number | null };
type LiveClass = { id: string; title: string; description: string | null; lesson_id: string | null; meeting_url: string; starts_at: string; ends_at: string | null };

export default async function StudentCoursePage({ params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (profile?.role !== "student") redirect("/");
  const now = new Date().toISOString();
  const { data: enrollment } = await supabase.from("course_enrollments").select("id,starts_at,ends_at")
    .eq("course_id", courseId).eq("student_id", user.id).eq("status", "active")
    .lte("starts_at", now).or(`ends_at.is.null,ends_at.gt.${now}`).maybeSingle();
  if (!enrollment) notFound();
  const { data: course, error: courseError } = await supabase.from("courses")
    .select("id,title,description,cover_path").eq("id", courseId).single();
  if (courseError || !course) notFound();
  const { data: moduleRows, error: moduleError } = await supabase.from("course_modules")
    .select("id,title,description,sort_order").eq("course_id", courseId).eq("status", "published").order("sort_order");
  const modules = (moduleRows || []) as Module[];
  const moduleIds = modules.map(item => item.id);
  const [{ data: lessonRows, error: lessonError }, { data: materialRows, error: materialError },
    { data: liveRows, error: liveError }, { data: progressRows, error: progressError }] = await Promise.all([
      moduleIds.length ? supabase.from("course_lessons").select("id,module_id,title,description,kind,content,external_url,duration_seconds,sort_order")
        .in("module_id", moduleIds).eq("status", "published").order("sort_order") : Promise.resolve({ data: [], error: null }),
      supabase.from("course_materials").select("id,title,description,lesson_id,storage_path,external_url,mime_type,file_size_bytes")
        .eq("course_id", courseId).eq("status", "published").order("created_at"),
      supabase.from("live_classes").select("id,title,description,lesson_id,meeting_url,starts_at,ends_at")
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
  const coverUrl = course.cover_path ? supabase.storage.from("platform-visuals").getPublicUrl(course.cover_path).data.publicUrl : null;\n  const totalLessons = lessons.length;
  const completedLessons = lessons.filter(item => completed.has(item.id)).length;
  const progressPercent = totalLessons ? Math.round(completedLessons / totalLessons * 100) : 0;
  const errors = [moduleError, lessonError, materialError, liveError, progressError].filter(Boolean);
  return <main className="min-h-screen bg-[#f5f6f1] text-[#20382d]">
    <header className="border-b border-[#e1e7df] bg-white"><div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
      <Link href="/student" className="text-sm font-semibold text-[#174638]">← Meus cursos</Link><span className="text-sm text-[#68756d]">Área do aluno</span>
    </div></header>
    <div className="mx-auto max-w-6xl px-6 py-10">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#668173]">Seu curso</p>
      <h1 className="mt-2 text-3xl font-semibold text-[#173f33]">{course.title}</h1>
      {course.description ? <p className="mt-2 max-w-3xl text-sm leading-6 text-[#68756d]">{course.description}</p> : null}
      <section className="mt-7 rounded-2xl border border-[#e1e7df] bg-white p-5">
        <div className="flex items-center justify-between gap-3"><h2 className="font-semibold text-[#174638]">Seu progresso</h2><span className="text-sm font-semibold text-[#477763]">{progressPercent}%</span></div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-[#edf1eb]"><div className="h-full rounded-full bg-[#477763]" style={{ width: `${progressPercent}%` }}/></div>
        <p className="mt-2 text-xs text-[#7b887f]">{completedLessons} de {totalLessons} aulas concluídas</p>
      </section>
      {errors.length ? <p className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">Algumas informações não puderam ser carregadas. Atualize a página ou contate o suporte.</p> : null}
      <section className="mt-8 space-y-5"><h2 className="text-xl font-semibold text-[#174638]">Conteúdo do curso</h2>
        {modules.length === 0 ? <p className="rounded-xl border border-dashed border-[#cbd8cd] p-8 text-sm text-[#68756d]">Ainda não há conteúdo publicado neste curso.</p> : modules.map(module => {
          const moduleLessons = lessons.filter(item => item.module_id === module.id);
          return <article key={module.id} className="rounded-2xl border border-[#e1e7df] bg-white p-6">
            <h3 className="text-lg font-semibold text-[#174638]">{module.sort_order + 1}. {module.title}</h3>
            {module.description ? <p className="mt-1 text-sm text-[#68756d]">{module.description}</p> : null}
            <div className="mt-4 space-y-3">{moduleLessons.map(lesson => <div key={lesson.id} className="rounded-xl bg-[#f7f8f5] p-4">
              <div className="flex flex-wrap items-start justify-between gap-3"><div><h4 className="font-medium text-[#34483d]">{lesson.sort_order + 1}. {lesson.title}</h4>
                {lesson.description ? <p className="mt-1 text-sm text-[#68756d]">{lesson.description}</p> : null}
                <p className="mt-1 text-xs text-[#7b887f]">{lesson.kind === "video" ? "Vídeo" : lesson.kind === "text" ? "Texto" : lesson.kind === "live" ? "Aula ao vivo" : "Conteúdo externo"}{lesson.duration_seconds ? ` · ${Math.ceil(lesson.duration_seconds / 60)} min` : ""}</p>
              </div>{completed.has(lesson.id) ? <span className="rounded-full bg-[#e7f1e9] px-3 py-1 text-xs font-semibold text-[#477763]">Concluída</span> : <form action={markLessonCompleted}><input type="hidden" name="course_id" value={courseId}/><input type="hidden" name="lesson_id" value={lesson.id}/><button className="rounded-lg border border-[#cbd8cd] px-3 py-2 text-xs font-semibold text-[#174638]">Marcar como concluída</button></form>}</div>
              {lesson.content ? <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-[#53645a]">{lesson.content}</p> : null}
              {lesson.external_url ? <a href={lesson.external_url} target="_blank" rel="noreferrer" className="mt-3 inline-block text-sm font-semibold text-[#477763] underline">Abrir conteúdo</a> : null}
              {signedMaterials.filter(m => m.lesson_id === lesson.id).map(m => <div key={m.id} className="mt-3 border-t border-[#e5eae3] pt-3"><p className="text-sm font-medium text-[#34483d]">{m.title}</p>{m.description ? <p className="mt-1 text-xs text-[#68756d]">{m.description}</p> : null}{m.signedUrl ? <a href={m.signedUrl} target="_blank" rel="noreferrer" className="mt-1 inline-block text-xs font-semibold text-[#477763] underline">Abrir material</a> : m.external_url ? <a href={m.external_url} target="_blank" rel="noreferrer" className="mt-1 inline-block text-xs font-semibold text-[#477763] underline">Abrir material</a> : <p className="mt-1 text-xs text-amber-700">Arquivo temporariamente indisponível.</p>}</div>)}
            </div>)}</div>
          </article>;
        })}
      </section>
      {signedMaterials.some(m => !m.lesson_id) ? <section className="mt-8 rounded-2xl border border-[#e1e7df] bg-white p-6"><h2 className="text-lg font-semibold text-[#174638]">Materiais gerais</h2>
        {signedMaterials.filter(m => !m.lesson_id).map(m => <div key={m.id} className="mt-3 border-t border-[#edf0eb] pt-3"><p className="text-sm font-medium">{m.title}</p>{m.description ? <p className="mt-1 text-xs text-[#68756d]">{m.description}</p> : null}{m.signedUrl ? <a href={m.signedUrl} target="_blank" rel="noreferrer" className="mt-1 inline-block text-xs font-semibold text-[#477763] underline">Abrir material</a> : m.external_url ? <a href={m.external_url} target="_blank" rel="noreferrer" className="mt-1 inline-block text-xs font-semibold text-[#477763] underline">Abrir material</a> : <p className="text-xs text-amber-700">Arquivo temporariamente indisponível.</p>}</div>)}
      </section> : null}
      {liveClasses.length ? <section className="mt-8 rounded-2xl border border-[#e1e7df] bg-white p-6"><h2 className="text-lg font-semibold text-[#174638]">Próximas aulas ao vivo</h2>
        {liveClasses.map(item => <div key={item.id} className="mt-4 border-t border-[#edf0eb] pt-4"><h3 className="font-medium">{item.title}</h3><p className="mt-1 text-xs text-[#68756d]">{new Date(item.starts_at).toLocaleString("pt-BR", { dateStyle: "full", timeStyle: "short", timeZone: "America/Recife" })}</p>{item.description ? <p className="mt-1 text-sm text-[#68756d]">{item.description}</p> : null}<a href={item.meeting_url} target="_blank" rel="noreferrer" className="mt-2 inline-block rounded-lg bg-[#174638] px-4 py-2 text-xs font-semibold text-white">Entrar na aula</a></div>)}
      </section> : null}
    </div>
  </main>;
}
