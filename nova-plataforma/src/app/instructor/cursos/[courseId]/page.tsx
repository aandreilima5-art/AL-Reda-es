import {ModuleOrganization,type CourseSubject} from "@/components/course/subject-manager";
import { getRequestRoleProfile } from "@/lib/workspace-context";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";
import { instructorSaveLesson, instructorSaveModule } from "./actions";
import { InstructorMaterialsSection } from "./materials-section";
import { InstructorLiveClassesSection } from "./live-classes-section";

type Module = { subject_id:string|null;content_category:string; id: string; title: string; description: string | null; sort_order: number; status: "draft" | "published" | "archived" };
type Lesson = { id: string; module_id: string; title: string; description: string | null; kind: "video" | "text" | "live" | "external"; content: string | null; external_url: string | null; duration_seconds: number | null; sort_order: number; status: "draft" | "published" | "archived" };
type Material = { id: string; title: string; description: string | null; lesson_id: string | null; subject_id:string|null; storage_path: string | null; external_url: string | null; mime_type: string | null; file_size_bytes: number | null; status: "draft" | "published" | "archived" };
type LiveClass = { id: string; title: string; description: string | null; lesson_id: string | null; subject_id:string|null; meeting_url: string; starts_at: string; ends_at: string | null; status: "draft" | "published" | "archived" };

const statusLabel = { draft: "Rascunho", published: "Publicado", archived: "Arquivado" };
const kindLabel = { video: "Vídeo", text: "Texto", live: "Aula ao vivo", external: "Conteúdo externo" };

export default async function InstructorCoursePage({ params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  const supabase = await createSupabaseServerClient();
  const user=await getRequestUser();
  if (!user) redirect("/login");
  const profile=await getRequestRoleProfile(user.id);
  if (profile?.role !== "instructor") redirect("/");

  const { data: assignment } = await supabase.from("course_instructors").select("course_id")
    .eq("course_id", courseId).eq("instructor_id", user.id).eq("active", true).maybeSingle();
  if (!assignment) notFound();

  const { data: course, error: courseError } = await supabase.from("courses")
    .select("id,title,description").eq("id", courseId).single();
  if (courseError || !course) notFound();

  const { data: moduleRows, error: moduleError } = await supabase.from("course_modules")
    .select("id,title,description,sort_order,status,subject_id,content_category").eq("course_id", courseId).order("sort_order");
  const {data:subjectRows,error:subjectError}=await supabase.from("course_subjects").select("id,title,area,description,color,sort_order,status,bank_subject_id").eq("course_id",courseId).order("sort_order");
  const subjects=(subjectRows||[]) as CourseSubject[];
  const {data:scope}=await supabase.from("course_instructors").select("subject_only").eq("course_id",courseId).eq("instructor_id",user.id).maybeSingle();
  const {data:mySubjects}=await supabase.from("course_subject_instructors").select("subject_id").eq("course_id",courseId).eq("instructor_id",user.id);
  const allowedSubjects=scope?.subject_only?subjects.filter(s=>mySubjects?.some(x=>x.subject_id===s.id)):subjects;
  const modules = (moduleRows || []) as Module[];
  const { data: lessonRows, error: lessonError } = modules.length
    ? await supabase.from("course_lessons").select("id,module_id,title,description,kind,content,external_url,duration_seconds,sort_order,status")
      .in("module_id", modules.map(m => m.id)).order("sort_order")
    : { data: [], error: null };
  const lessons = (lessonRows || []) as Lesson[];
  const [{ data: materialRows, error: materialError }, { data: liveRows, error: liveError }] = await Promise.all([
    supabase.from("course_materials").select("id,title,description,lesson_id,subject_id,storage_path,external_url,mime_type,file_size_bytes,status")
      .eq("course_id", courseId).order("created_at", { ascending: false }),
    supabase.from("live_classes").select("id,title,description,lesson_id,subject_id,meeting_url,starts_at,ends_at,status")
      .eq("course_id", courseId).order("starts_at", { ascending: true })
  ]);
  const materials = (materialRows || []) as Material[];
  const liveClasses = (liveRows || []) as LiveClass[];

  return <main className="min-h-screen bg-[#f5f6f1] text-[#20382d]">
    <header className="border-b border-[#e1e7df] bg-white"><div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
      <Link href="/instructor" className="text-sm font-semibold text-[#174638]">← Painel do instrutor</Link>
      <span className="text-sm text-[#68756d]">Gestão de conteúdo</span>
    </div></header>
    <div className="mx-auto max-w-6xl px-6 py-10">
      <div data-rsa-page-title="cluster"><p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#668173]">Curso associado</p>
      <h1 className="mt-2 text-3xl font-semibold text-[#173f33]">{course.title}</h1>
      {course.description ? <p className="mt-2 max-w-3xl text-sm leading-6 text-[#68756d]">{course.description}</p> : null}</div>
      {subjectError&&<p role="alert">Não foi possível carregar disciplinas.</p>}<div className="mt-6 flex flex-wrap gap-2">{allowedSubjects.map(s=><span key={s.id} className="rsa-work-panel rounded-xl border px-4 py-2 text-sm font-semibold">{s.area?s.area+" · ":""}{s.title}</span>)}</div>
      <div className="mt-8 rounded-2xl border border-[#e1e7df] bg-white p-6">
        <h2 className="text-lg font-semibold text-[#174638]">Adicionar módulo</h2>
        <form action={instructorSaveModule} className="mt-4 grid gap-3 md:grid-cols-2"><ModuleOrganization subjects={allowedSubjects}/>
          <input type="hidden" name="course_id" value={courseId}/>
          <input name="title" required maxLength={160} placeholder="Título do módulo" className="rounded-xl border border-[#dce4dc] px-4 py-3 text-sm"/>
          <input name="sort_order" type="number" min="0" defaultValue={modules.length} aria-label="Ordem" className="rounded-xl border border-[#dce4dc] px-4 py-3 text-sm"/>
          <textarea name="description" rows={2} placeholder="Descrição (opcional)" className="rounded-xl border border-[#dce4dc] px-4 py-3 text-sm md:col-span-2"/>
          <select name="status" defaultValue="draft" className="rounded-xl border border-[#dce4dc] bg-white px-4 py-3 text-sm"><option value="draft">Rascunho</option><option value="published">Publicado</option><option value="archived">Arquivado</option></select>
          <button className="rounded-xl bg-[#174638] px-5 py-3 text-sm font-semibold text-white">Criar módulo</button>
        </form>
      </div>
      {moduleError || lessonError ? <p className="mt-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{moduleError?.message || lessonError?.message}</p> :
      modules.length === 0 ? <p className="mt-8 rounded-2xl border border-dashed border-[#cbd8cd] p-8 text-center text-sm text-[#68756d]">Este curso ainda não possui módulos.</p> :
      <section className="mt-8 space-y-5">
        {modules.map(module => {
          const moduleLessons = lessons.filter(lesson => lesson.module_id === module.id);
          return <article key={module.id} className="rounded-2xl border border-[#e1e7df] bg-white p-6">
            <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-semibold text-[#174638]">{module.sort_order + 1}. {module.title}</h2><p className="text-xs opacity-70">{subjects.find(s=>s.id===module.subject_id)?.title||"Conteúdo geral"}</p>{module.description ? <p className="mt-1 text-sm text-[#68756d]">{module.description}</p> : null}</div><span className="rounded-full bg-[#edf2ed] px-3 py-1 text-xs font-semibold text-[#547365]">{statusLabel[module.status]}</span></div>
            <form action={instructorSaveModule} className="mt-4 grid gap-3 border-y border-[#edf0eb] py-4 md:grid-cols-2"><ModuleOrganization subjects={allowedSubjects} module={module}/>
              <input type="hidden" name="course_id" value={courseId}/><input type="hidden" name="id" value={module.id}/>
              <input name="title" required defaultValue={module.title} aria-label="Título" className="rounded-lg border border-[#dce4dc] px-3 py-2 text-sm"/>
              <input name="sort_order" type="number" min="0" defaultValue={module.sort_order} aria-label="Ordem" className="rounded-lg border border-[#dce4dc] px-3 py-2 text-sm"/>
              <input name="description" defaultValue={module.description || ""} aria-label="Descrição" className="rounded-lg border border-[#dce4dc] px-3 py-2 text-sm"/>
              <select name="status" defaultValue={module.status} className="rounded-lg border border-[#dce4dc] bg-white px-3 py-2 text-sm"><option value="draft">Rascunho</option><option value="published">Publicado</option><option value="archived">Arquivado</option></select>
              <button className="rounded-lg border border-[#cbd8cd] px-4 py-2 text-sm font-semibold text-[#174638] md:col-span-2">Salvar módulo</button>
            </form>
            <div className="mt-5 flex items-center justify-between"><h3 className="text-sm font-semibold text-[#34483d]">Aulas ({moduleLessons.length})</h3></div>
            <div className="mt-3 space-y-3">
              {moduleLessons.map(lesson => <details key={lesson.id} className="rounded-xl bg-[#f7f8f5] p-4">
                <summary className="cursor-pointer text-sm font-medium text-[#34483d]">{lesson.sort_order + 1}. {lesson.title} <span className="text-xs text-[#7b887f]">· {kindLabel[lesson.kind]} · {statusLabel[lesson.status]}</span></summary>
                <form action={instructorSaveLesson} className="mt-4 grid gap-3 md:grid-cols-2">
                  <input type="hidden" name="course_id" value={courseId}/><input type="hidden" name="module_id" value={module.id}/><input type="hidden" name="id" value={lesson.id}/>
                  <input name="title" required defaultValue={lesson.title} aria-label="Título" className="rounded-lg border border-[#dce4dc] px-3 py-2 text-sm"/>
                  <select name="kind" defaultValue={lesson.kind} className="rounded-lg border border-[#dce4dc] bg-white px-3 py-2 text-sm"><option value="video">Vídeo</option><option value="text">Texto</option><option value="live">Aula ao vivo</option><option value="external">Conteúdo externo</option></select>
                  <input name="sort_order" type="number" min="0" defaultValue={lesson.sort_order} aria-label="Ordem" className="rounded-lg border border-[#dce4dc] px-3 py-2 text-sm"/>
                  <input name="duration_seconds" type="number" min="0" defaultValue={lesson.duration_seconds ?? ""} placeholder="Duração em segundos" className="rounded-lg border border-[#dce4dc] px-3 py-2 text-sm"/>
                  <textarea name="description" rows={2} defaultValue={lesson.description || ""} placeholder="Descrição" className="rounded-lg border border-[#dce4dc] px-3 py-2 text-sm md:col-span-2"/>
                  <textarea name="content" rows={3} defaultValue={lesson.content || ""} placeholder="Conteúdo textual" className="rounded-lg border border-[#dce4dc] px-3 py-2 text-sm md:col-span-2"/>
                  <input name="external_url" type="url" defaultValue={lesson.external_url || ""} placeholder="Link do Google Drive ou externo HTTPS" className="rounded-lg border border-[#dce4dc] px-3 py-2 text-sm"/>
                  <select name="status" defaultValue={lesson.status} className="rounded-lg border border-[#dce4dc] bg-white px-3 py-2 text-sm"><option value="draft">Rascunho</option><option value="published">Publicado</option><option value="archived">Arquivado</option></select>
                  <button className="rounded-lg border border-[#cbd8cd] px-4 py-2 text-sm font-semibold text-[#174638] md:col-span-2">Salvar aula</button>
                </form>
              </details>)}
            </div>
            <details className="mt-5 rounded-xl border border-[#e1e7df] p-4">
              <summary className="cursor-pointer text-sm font-semibold text-[#477763]">Adicionar aula</summary>
              <form action={instructorSaveLesson} className="mt-4 grid gap-3 md:grid-cols-2">
                <input type="hidden" name="course_id" value={courseId}/><input type="hidden" name="module_id" value={module.id}/>
                <input name="title" required maxLength={160} placeholder="Título da aula" className="rounded-lg border border-[#dce4dc] px-3 py-2 text-sm"/>
                <select name="kind" defaultValue="video" className="rounded-lg border border-[#dce4dc] bg-white px-3 py-2 text-sm"><option value="video">Vídeo</option><option value="text">Texto</option><option value="live">Aula ao vivo</option><option value="external">Conteúdo externo</option></select>
                <input name="sort_order" type="number" min="0" defaultValue={moduleLessons.length} aria-label="Ordem" className="rounded-lg border border-[#dce4dc] px-3 py-2 text-sm"/>
                <input name="duration_seconds" type="number" min="0" placeholder="Duração em segundos" className="rounded-lg border border-[#dce4dc] px-3 py-2 text-sm"/>
                <textarea name="description" rows={2} placeholder="Descrição" className="rounded-lg border border-[#dce4dc] px-3 py-2 text-sm md:col-span-2"/>
                <textarea name="content" rows={3} placeholder="Conteúdo textual" className="rounded-lg border border-[#dce4dc] px-3 py-2 text-sm md:col-span-2"/>
                <input name="external_url" type="url" placeholder="Link externo HTTPS" className="rounded-lg border border-[#dce4dc] px-3 py-2 text-sm"/>
                <select name="status" defaultValue="draft" className="rounded-lg border border-[#dce4dc] bg-white px-3 py-2 text-sm"><option value="draft">Rascunho</option><option value="published">Publicado</option><option value="archived">Arquivado</option></select>
                <button className="rounded-lg bg-[#174638] px-4 py-2.5 text-sm font-semibold text-white md:col-span-2">Cadastrar aula</button>
              </form>
            </details>
          </article>;
        })}
      </section>}
      {materialError ? <p className="mt-8 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">Não foi possível carregar os materiais: {materialError.message}</p> :
        <InstructorMaterialsSection courseId={courseId} subjects={allowedSubjects} lessons={lessons.map(({ id, title }) => ({ id, title }))} materials={materials} />}
      {liveError ? <p className="mt-8 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">Não foi possível carregar os encontros: {liveError.message}</p> :
        <InstructorLiveClassesSection courseId={courseId} subjects={allowedSubjects} lessons={lessons.map(({ id, title }) => ({ id, title }))} liveClasses={liveClasses} />}
      <p className="mt-8 text-xs text-[#7b887f]">Instrutores podem criar, editar e publicar conteúdo apenas nos cursos associados. Exclusões permanecem restritas ao administrador.</p>
    </div>
  </main>;
}
