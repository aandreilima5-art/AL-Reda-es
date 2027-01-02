import SubjectManager, {ModuleOrganization,type CourseSubject} from "@/components/course/subject-manager";
import { getRequestRoleProfile } from "@/lib/workspace-context";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";
import { saveLesson, saveModule } from "./actions";
import { MaterialsSection } from "./materials-section";
import { LiveClassesSection } from "./live-classes-section";

type Module = { subject_id:string|null;content_category:string;
  id: string;
  course_id: string;
  title: string;
  description: string | null;
  sort_order: number;
  status: "draft" | "published" | "archived";
};

type Lesson = {
  id: string;
  module_id: string;
  title: string;
  description: string | null;
  kind: "video" | "text" | "live" | "external";
  content: string | null;
  external_url: string | null;
  duration_seconds: number | null;
  sort_order: number;
  status: "draft" | "published" | "archived";
};

const publicationLabels = { draft: "Rascunho", published: "Publicado", archived: "Arquivado" };
const kindLabels = { video: "Vídeo", text: "Texto", live: "Aula ao vivo", external: "Conteúdo externo" };

export default async function CourseContentPage({ params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  const supabase = await createSupabaseServerClient();
  const user=await getRequestUser();
  if (!user) redirect("/login");

  const profile=await getRequestRoleProfile(user.id);
  if (profile?.role !== "admin") redirect("/");

  const { data: course, error: courseError } = await supabase
    .from("courses")
    .select("id,title,slug")
    .eq("id", courseId)
    .single();

  if (courseError || !course) notFound();

  const { data: moduleData, error: moduleError } = await supabase
    .from("course_modules")
    .select("id,course_id,title,description,sort_order,status,subject_id,content_category,subject_id,content_category")
    .eq("course_id", courseId)
    .order("sort_order", { ascending: true });

  const {data:subjectRows,error:subjectError}=await supabase.from("course_subjects").select("id,title,area,description,color,sort_order,status,bank_subject_id").eq("course_id",courseId).order("sort_order");
  const subjects=(subjectRows||[]) as CourseSubject[];
  const [{data:catalog},{data:instructorRows},{data:scopeRows}]=await Promise.all([
   supabase.from("private_lesson_subjects").select("id,name").eq("is_active",true).order("name"),
   supabase.from("course_instructors").select("instructor_id,subject_only").eq("course_id",courseId).eq("active",true),
   supabase.from("course_subject_instructors").select("instructor_id,subject_id").eq("course_id",courseId)
  ]);
  const {data:names}=instructorRows?.length?await supabase.from("profiles").select("id,full_name").in("id",instructorRows.map(x=>x.instructor_id)):{data:[]};
  const instructors=(instructorRows||[]).map(i=>({...i,name:(names||[]).find(x=>x.id===i.instructor_id)?.full_name||"Instrutor",subject_ids:(scopeRows||[]).filter(x=>x.instructor_id===i.instructor_id).map(x=>x.subject_id)}));
  const modules = (moduleData || []) as Module[];
  const { data: lessonData, error: lessonError } = modules.length
    ? await supabase.from("course_lessons")
        .select("id,module_id,title,description,kind,content,external_url,duration_seconds,sort_order,status")
        .in("module_id", modules.map((module) => module.id))
        .order("sort_order", { ascending: true })
    : { data: [], error: null };

  const lessons = (lessonData || []) as Lesson[];

  const { data: materialData, error: materialError } = await supabase
    .from("course_materials")
    .select("id,title,description,lesson_id,subject_id,storage_path,external_url,mime_type,file_size_bytes,status")
    .eq("course_id", courseId)
    .order("created_at", { ascending: false });

  const materials = materialData || [];

  const { data: liveClassData, error: liveClassError } = await supabase
    .from("live_classes")
    .select("id,title,description,lesson_id,subject_id,meeting_url,starts_at,ends_at,status")
    .eq("course_id", courseId)
    .order("starts_at", { ascending: true });

  const liveClasses = liveClassData || [];

  return (
    <main className="min-h-screen bg-[#f5f6f1] text-[#20382d]">
      <header className="border-b border-[#e1e7df] bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-5">
          <Link href="/admin" className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#174638] text-sm font-semibold text-[#f3f1e9]">AM</span>
            <span className="text-sm font-semibold text-[#174638]">Painel administrativo</span>
          </Link>
          <Link href="/admin/cursos" className="text-sm font-medium text-[#547365] hover:text-[#174638]">Voltar aos cursos</Link>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-6 py-10">
        <div data-rsa-page-title="cluster"><p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#668173]">Conteúdo do curso</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#173f33]">{course.title}</h1>
        <p className="mt-2 text-sm text-[#68756d]">Organize a estrutura didática em módulos e aulas. Instrutores associados também poderão publicar conteúdos dentro das permissões definidas.</p></div>

        {subjectError?<p role="alert">Não foi possível carregar disciplinas.</p>:<SubjectManager courseId={courseId} subjects={subjects} catalog={catalog||[]} instructors={instructors} generalModules={modules.filter(m=>m.subject_id===null)}/>}
        <section className="mt-8 rounded-2xl border border-[#e1e7df] bg-white p-6 sm:p-8">
          <h2 className="text-lg font-semibold text-[#174638]">Adicionar módulo</h2>
          <form action={saveModule} className="mt-5 grid gap-4 md:grid-cols-2"><ModuleOrganization subjects={subjects}/>
            <input type="hidden" name="course_id" value={courseId} />
            <div>
              <label htmlFor="module-title" className="mb-2 block text-sm font-medium">Título do módulo</label>
              <input id="module-title" name="title" required maxLength={160} placeholder="Ex.: Fundamentos da redação" className="w-full rounded-xl border border-[#dce4dc] px-4 py-3 text-sm outline-none focus:border-[#477763]" />
            </div>
            <div>
              <label htmlFor="module-order" className="mb-2 block text-sm font-medium">Ordem</label>
              <input id="module-order" name="sort_order" type="number" min="0" defaultValue="0" className="w-full rounded-xl border border-[#dce4dc] px-4 py-3 text-sm outline-none focus:border-[#477763]" />
            </div>
            <div className="md:col-span-2">
              <label htmlFor="module-description" className="mb-2 block text-sm font-medium">Descrição</label>
              <textarea id="module-description" name="description" rows={2} className="w-full rounded-xl border border-[#dce4dc] px-4 py-3 text-sm outline-none focus:border-[#477763]" />
            </div>
            <div>
              <label htmlFor="module-status" className="mb-2 block text-sm font-medium">Publicação</label>
              <select id="module-status" name="status" defaultValue="draft" className="w-full rounded-xl border border-[#dce4dc] bg-white px-4 py-3 text-sm">
                <option value="draft">Rascunho</option><option value="published">Publicado</option><option value="archived">Arquivado</option>
              </select>
            </div>
            <div className="flex items-end">
              <button className="rounded-xl bg-[#174638] px-5 py-3 text-sm font-semibold text-white hover:bg-[#205b49]">Adicionar módulo</button>
            </div>
          </form>
        </section>

        <section className="mt-10">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-semibold text-[#174638]">Estrutura do curso</h2>
            <span className="rounded-full bg-[#e8eee7] px-3 py-1 text-xs font-semibold text-[#547365]">{modules.length} módulos · {lessons.length} aulas</span>
          </div>

          {moduleError || lessonError ? (
            <p className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">Não foi possível carregar todo o conteúdo: {moduleError?.message || lessonError?.message}</p>
          ) : modules.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#cbd8cd] bg-white/70 p-10 text-center text-sm text-[#68756d]">Este curso ainda não possui módulos.</div>
          ) : (
            <div className="space-y-6">
              {modules.map((module) => {
                const moduleLessons = lessons.filter((lesson) => lesson.module_id === module.id);
                return (
                  <article key={module.id} className="rounded-2xl border border-[#e1e7df] bg-white p-6 sm:p-8">
                    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="text-lg font-semibold text-[#174638]">{module.sort_order + 1}. {module.title}</h3>
                        {module.description ? <p className="mt-1 text-sm text-[#68756d]">{module.description}</p> : null}
                      </div>
                      <span className="rounded-full bg-[#edf2ed] px-3 py-1 text-xs font-semibold text-[#547365]">{publicationLabels[module.status]}</span>
                    </div>

                    <form action={saveModule} className="grid gap-3 border-y border-[#edf0eb] py-5 md:grid-cols-2"><ModuleOrganization subjects={subjects} module={module}/>
                      <input type="hidden" name="course_id" value={courseId} />
                      <input type="hidden" name="id" value={module.id} />
                      <div>
                        <label htmlFor={`module-edit-title-${module.id}`} className="mb-1.5 block text-xs font-semibold text-[#53645a]">Título</label>
                        <input id={`module-edit-title-${module.id}`} name="title" required defaultValue={module.title} className="w-full rounded-lg border border-[#dce4dc] px-3 py-2.5 text-sm" />
                      </div>
                      <div>
                        <label htmlFor={`module-edit-order-${module.id}`} className="mb-1.5 block text-xs font-semibold text-[#53645a]">Ordem</label>
                        <input id={`module-edit-order-${module.id}`} name="sort_order" type="number" min="0" defaultValue={module.sort_order} className="w-full rounded-lg border border-[#dce4dc] px-3 py-2.5 text-sm" />
                      </div>
                      <div>
                        <label htmlFor={`module-edit-description-${module.id}`} className="mb-1.5 block text-xs font-semibold text-[#53645a]">Descrição</label>
                        <input id={`module-edit-description-${module.id}`} name="description" defaultValue={module.description || ""} className="w-full rounded-lg border border-[#dce4dc] px-3 py-2.5 text-sm" />
                      </div>
                      <div>
                        <label htmlFor={`module-edit-status-${module.id}`} className="mb-1.5 block text-xs font-semibold text-[#53645a]">Publicação</label>
                        <select id={`module-edit-status-${module.id}`} name="status" defaultValue={module.status} className="w-full rounded-lg border border-[#dce4dc] bg-white px-3 py-2.5 text-sm">
                          <option value="draft">Rascunho</option><option value="published">Publicado</option><option value="archived">Arquivado</option>
                        </select>
                      </div>
                      <div className="md:col-span-2"><button className="rounded-lg border border-[#cbd8cd] px-4 py-2 text-sm font-semibold text-[#174638] hover:bg-[#f2f6f1]">Salvar módulo</button></div>
                    </form>

                    <div className="mt-5">
                      <h4 className="text-sm font-semibold text-[#34483d]">Aulas ({moduleLessons.length})</h4>
                      {moduleLessons.length ? (
                        <ol className="mt-3 space-y-2">
                          {moduleLessons.map((lesson) => (
                            <li key={lesson.id} className="rounded-xl bg-[#f7f8f5] p-4">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div><p className="text-sm font-medium text-[#34483d]">{lesson.sort_order + 1}. {lesson.title}</p><p className="mt-1 text-xs text-[#7b887f]">{kindLabels[lesson.kind]} · {publicationLabels[lesson.status]}</p></div>
                                <span className="text-xs text-[#7b887f]">{lesson.duration_seconds ? Math.ceil(lesson.duration_seconds / 60) + " min" : "Sem duração definida"}</span>
                              </div>
                              <details className="mt-3">
                                <summary className="cursor-pointer text-xs font-semibold text-[#477763]">Editar aula</summary>
                                <form action={saveLesson} className="mt-4 grid gap-3 md:grid-cols-2">
                                  <input type="hidden" name="course_id" value={courseId} />
                                  <input type="hidden" name="module_id" value={module.id} />
                                  <input type="hidden" name="id" value={lesson.id} />
                                  <div><label htmlFor={`edit-lesson-title-${lesson.id}`} className="mb-1 block text-xs font-semibold text-[#53645a]">Título</label><input id={`edit-lesson-title-${lesson.id}`} name="title" required defaultValue={lesson.title} className="w-full rounded-lg border border-[#dce4dc] px-3 py-2 text-sm" /></div>
                                  <div><label htmlFor={`edit-lesson-kind-${lesson.id}`} className="mb-1 block text-xs font-semibold text-[#53645a]">Tipo</label><select id={`edit-lesson-kind-${lesson.id}`} name="kind" defaultValue={lesson.kind} className="w-full rounded-lg border border-[#dce4dc] bg-white px-3 py-2 text-sm"><option value="video">Vídeo</option><option value="text">Texto</option><option value="live">Aula ao vivo</option><option value="external">Conteúdo externo</option></select></div>
                                  <div><label htmlFor={`edit-lesson-order-${lesson.id}`} className="mb-1 block text-xs font-semibold text-[#53645a]">Ordem</label><input id={`edit-lesson-order-${lesson.id}`} name="sort_order" type="number" min="0" defaultValue={lesson.sort_order} className="w-full rounded-lg border border-[#dce4dc] px-3 py-2 text-sm" /></div>
                                  <div><label htmlFor={`edit-lesson-duration-${lesson.id}`} className="mb-1 block text-xs font-semibold text-[#53645a]">Duração (segundos)</label><input id={`edit-lesson-duration-${lesson.id}`} name="duration_seconds" type="number" min="0" defaultValue={lesson.duration_seconds ?? ""} className="w-full rounded-lg border border-[#dce4dc] px-3 py-2 text-sm" /></div>
                                  <div className="md:col-span-2"><label htmlFor={`edit-lesson-description-${lesson.id}`} className="mb-1 block text-xs font-semibold text-[#53645a]">Descrição</label><textarea id={`edit-lesson-description-${lesson.id}`} name="description" rows={2} defaultValue={lesson.description || ""} className="w-full rounded-lg border border-[#dce4dc] px-3 py-2 text-sm" /></div>
                                  <div className="md:col-span-2"><label htmlFor={`edit-lesson-content-${lesson.id}`} className="mb-1 block text-xs font-semibold text-[#53645a]">Conteúdo textual</label><textarea id={`edit-lesson-content-${lesson.id}`} name="content" rows={3} defaultValue={lesson.content || ""} className="w-full rounded-lg border border-[#dce4dc] px-3 py-2 text-sm" /></div>
                                  <div><label htmlFor={`edit-lesson-url-${lesson.id}`} className="mb-1 block text-xs font-semibold text-[#53645a]">Link do Google Drive ou externo</label><input id={`edit-lesson-url-${lesson.id}`} name="external_url" type="url" defaultValue={lesson.external_url || ""} className="w-full rounded-lg border border-[#dce4dc] px-3 py-2 text-sm" /></div>
                                  <div><label htmlFor={`edit-lesson-status-${lesson.id}`} className="mb-1 block text-xs font-semibold text-[#53645a]">Publicação</label><select id={`edit-lesson-status-${lesson.id}`} name="status" defaultValue={lesson.status} className="w-full rounded-lg border border-[#dce4dc] bg-white px-3 py-2 text-sm"><option value="draft">Rascunho</option><option value="published">Publicado</option><option value="archived">Arquivado</option></select></div>
                                  <div className="md:col-span-2 pt-2"><button type="submit" className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#20d6a0] px-6 py-3 text-sm font-extrabold text-[#06283a] shadow-lg shadow-[#20d6a0]/20 transition hover:-translate-y-0.5 hover:bg-[#69f0c4] focus:outline-none focus:ring-4 focus:ring-[#20d6a0]/30 sm:w-auto"><span aria-hidden="true">✓</span> Salvar aula</button><p className="mt-2 text-xs text-slate-400">Clique para gravar as alterações desta aula.</p></div>
                                </form>
                              </details>
                            </li>
                          ))}
                        </ol>
                      ) : <p className="mt-2 text-sm text-[#7b887f]">Nenhuma aula cadastrada neste módulo.</p>}
                    </div>

                    <details className="mt-5 rounded-xl border border-[#e1e7df] p-4">
                      <summary className="cursor-pointer text-sm font-semibold text-[#477763]">Adicionar aula a este módulo</summary>
                      <form action={saveLesson} className="mt-4 grid gap-4 md:grid-cols-2">
                        <input type="hidden" name="course_id" value={courseId} />
                        <input type="hidden" name="module_id" value={module.id} />
                        <div>
                          <label htmlFor={`lesson-title-${module.id}`} className="mb-1.5 block text-xs font-semibold text-[#53645a]">Título da aula</label>
                          <input id={`lesson-title-${module.id}`} name="title" required maxLength={160} className="w-full rounded-lg border border-[#dce4dc] px-3 py-2.5 text-sm" />
                        </div>
                        <div>
                          <label htmlFor={`lesson-kind-${module.id}`} className="mb-1.5 block text-xs font-semibold text-[#53645a]">Tipo</label>
                          <select id={`lesson-kind-${module.id}`} name="kind" defaultValue="video" className="w-full rounded-lg border border-[#dce4dc] bg-white px-3 py-2.5 text-sm">
                            <option value="video">Vídeo</option><option value="text">Texto</option><option value="live">Aula ao vivo</option><option value="external">Conteúdo externo</option>
                          </select>
                        </div>
                        <div>
                          <label htmlFor={`lesson-order-${module.id}`} className="mb-1.5 block text-xs font-semibold text-[#53645a]">Ordem</label>
                          <input id={`lesson-order-${module.id}`} name="sort_order" type="number" min="0" defaultValue={moduleLessons.length} className="w-full rounded-lg border border-[#dce4dc] px-3 py-2.5 text-sm" />
                        </div>
                        <div>
                          <label htmlFor={`lesson-duration-${module.id}`} className="mb-1.5 block text-xs font-semibold text-[#53645a]">Duração (segundos)</label>
                          <input id={`lesson-duration-${module.id}`} name="duration_seconds" type="number" min="0" className="w-full rounded-lg border border-[#dce4dc] px-3 py-2.5 text-sm" />
                        </div>
                        <div className="md:col-span-2">
                          <label htmlFor={`lesson-description-${module.id}`} className="mb-1.5 block text-xs font-semibold text-[#53645a]">Descrição</label>
                          <textarea id={`lesson-description-${module.id}`} name="description" rows={2} className="w-full rounded-lg border border-[#dce4dc] px-3 py-2.5 text-sm" />
                        </div>
                        <div className="md:col-span-2">
                          <label htmlFor={`lesson-content-${module.id}`} className="mb-1.5 block text-xs font-semibold text-[#53645a]">Conteúdo textual (quando aplicável)</label>
                          <textarea id={`lesson-content-${module.id}`} name="content" rows={3} className="w-full rounded-lg border border-[#dce4dc] px-3 py-2.5 text-sm" />
                        </div>
                        <div>
                          <label htmlFor={`lesson-url-${module.id}`} className="mb-1.5 block text-xs font-semibold text-[#53645a]">Link do Google Drive ou externo (opcional)</label>
                          <input id={`lesson-url-${module.id}`} name="external_url" type="url" placeholder="Cole o link de compartilhamento do Drive" className="w-full rounded-lg border border-[#dce4dc] px-3 py-2.5 text-sm" />
                        </div>
                        <div>
                          <label htmlFor={`lesson-status-${module.id}`} className="mb-1.5 block text-xs font-semibold text-[#53645a]">Publicação</label>
                          <select id={`lesson-status-${module.id}`} name="status" defaultValue="draft" className="w-full rounded-lg border border-[#dce4dc] bg-white px-3 py-2.5 text-sm">
                            <option value="draft">Rascunho</option><option value="published">Publicado</option><option value="archived">Arquivado</option>
                          </select>
                        </div>
                        <div className="md:col-span-2 pt-2"><button type="submit" className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#20d6a0] px-6 py-3 text-sm font-extrabold text-[#06283a] shadow-lg shadow-[#20d6a0]/20 transition hover:-translate-y-0.5 hover:bg-[#69f0c4] focus:outline-none focus:ring-4 focus:ring-[#20d6a0]/30 sm:w-auto"><span aria-hidden="true">＋</span> Cadastrar aula</button></div>
                      </form>
                    </details>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {materialError ? (
          <p className="mt-8 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">Não foi possível carregar os materiais: {materialError.message}</p>
        ) : (
          <MaterialsSection courseId={courseId} subjects={subjects} lessons={lessons.map(({ id, title }) => ({ id, title }))} materials={materials} />
        )}

        {liveClassError ? (
          <p className="mt-8 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">Não foi possível carregar os encontros: {liveClassError.message}</p>
        ) : (
          <LiveClassesSection courseId={courseId} subjects={subjects} lessons={lessons.map(({ id, title }) => ({ id, title }))} liveClasses={liveClasses} />
        )}
      </div>
    </main>
  );
}
