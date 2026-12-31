import {ResourceSubject,type CourseSubject} from "@/components/course/subject-manager";
import { createCourseMaterial, updateCourseMaterial } from "./materials-actions";

type LessonOption = { id: string; title: string };
type Material = {
  id: string;
  title: string;
  description: string | null;
  lesson_id: string | null; subject_id:string|null;
  storage_path: string | null;
  external_url: string | null;
  mime_type: string | null;
  file_size_bytes: number | null;
  status: "draft" | "published" | "archived";
};

const statusLabels = { draft: "Rascunho", published: "Publicado", archived: "Arquivado" };

function formatSize(bytes: number | null) {
  if (!bytes) return "Tamanho não informado";
  return bytes < 1024 * 1024
    ? `${Math.round(bytes / 1024)} KB`
    : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function MaterialsSection({
  courseId, subjects,
  lessons,
  materials
}: {
  courseId: string; subjects:CourseSubject[];
  lessons: LessonOption[];
  materials: Material[];
}) {
  return (
    <section className="mt-10">
      <div className="mb-4">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#668173]">Biblioteca do curso</p>
        <h2 className="mt-2 text-xl font-semibold text-[#174638]">Materiais didáticos</h2>
        <p className="mt-1 text-sm text-[#68756d]">Envie um arquivo ou cole um link do Google Drive. Vídeos, PDFs, Docs, Slides e Planilhas compatíveis podem aparecer incorporados na sala do aluno.</p>
      </div>

      <div className="rounded-2xl border border-[#e1e7df] bg-white p-6 sm:p-8">
        <h3 className="text-base font-semibold text-[#174638]">Adicionar material</h3>
        <form action={createCourseMaterial} encType="multipart/form-data" className="mt-5 grid gap-4 md:grid-cols-2"><ResourceSubject subjects={subjects}/>
          <input type="hidden" name="course_id" value={courseId} />
          <div>
            <label htmlFor="material-title" className="mb-1.5 block text-sm font-medium">Título do material</label>
            <input id="material-title" name="title" required maxLength={160} className="w-full rounded-xl border border-[#dce4dc] px-4 py-3 text-sm outline-none focus:border-[#477763]" placeholder="Ex.: Apostila de introdução" />
          </div>
          <div>
            <label htmlFor="material-lesson" className="mb-1.5 block text-sm font-medium">Vincular a uma aula (opcional)</label>
            <select id="material-lesson" name="lesson_id" defaultValue="" className="w-full rounded-xl border border-[#dce4dc] bg-white px-4 py-3 text-sm">
              <option value="">Material geral do curso</option>
              {lessons.map((lesson) => <option key={lesson.id} value={lesson.id}>{lesson.title}</option>)}
            </select>
          </div>
          <div className="md:col-span-2">
            <label htmlFor="material-description" className="mb-1.5 block text-sm font-medium">Descrição (opcional)</label>
            <textarea id="material-description" name="description" rows={2} className="w-full rounded-xl border border-[#dce4dc] px-4 py-3 text-sm outline-none focus:border-[#477763]" />
          </div>
          <div>
            <label htmlFor="material-file" className="mb-1.5 block text-sm font-medium">Arquivo (máximo 25 MB)</label>
            <input id="material-file" name="file" type="file" accept=".pdf,.jpg,.jpeg,.png,.txt,.doc,.docx" className="w-full rounded-xl border border-[#dce4dc] bg-white px-3 py-2.5 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-[#edf2ed] file:px-3 file:py-2 file:text-xs file:font-semibold file:text-[#315e49]" />
            <p className="mt-1 text-xs text-[#7b887f]">PDF, JPG, PNG, TXT, DOC ou DOCX. Para outros formatos, use um link do Google Drive.</p>
          </div>
          <div>
            <label htmlFor="material-url" className="mb-1.5 block text-sm font-medium">Link do Google Drive ou externo HTTPS</label>
            <input id="material-url" name="external_url" type="url" placeholder="Cole aqui o link de compartilhamento do Drive" className="w-full rounded-xl border border-[#dce4dc] px-4 py-3 text-sm outline-none focus:border-[#477763]" />
          </div>
          <div>
            <label htmlFor="material-status" className="mb-1.5 block text-sm font-medium">Publicação</label>
            <select id="material-status" name="status" defaultValue="draft" className="w-full rounded-xl border border-[#dce4dc] bg-white px-4 py-3 text-sm">
              <option value="draft">Rascunho</option><option value="published">Publicado</option><option value="archived">Arquivado</option>
            </select>
          </div>
          <div className="flex items-end">
            <button className="rounded-xl bg-[#174638] px-5 py-3 text-sm font-semibold text-white hover:bg-[#205b49]">Salvar material</button>
          </div>
        </form>
      </div>

      <div className="mt-5">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-base font-semibold text-[#174638]">Materiais cadastrados</h3>
          <span className="rounded-full bg-[#e8eee7] px-3 py-1 text-xs font-semibold text-[#547365]">{materials.length} {materials.length === 1 ? "material" : "materiais"}</span>
        </div>
        {materials.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#cbd8cd] bg-white/70 p-8 text-center text-sm text-[#68756d]">Nenhum material cadastrado neste curso.</div>
        ) : (
          <div className="space-y-3">
            {materials.map((material) => (
              <article key={material.id} className="rounded-2xl border border-[#e1e7df] bg-white p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h4 className="font-semibold text-[#174638]">{material.title}</h4>
                    <p className="mt-1 text-xs text-[#7b887f]">
                      {material.storage_path ? "Arquivo privado" : "Link externo"} · {formatSize(material.file_size_bytes)}
                      {material.mime_type ? ` · ${material.mime_type}` : ""}
                    </p>
                    <p className="mt-1 text-xs text-[#7b887f]">{material.lesson_id ? lessons.find((lesson) => lesson.id === material.lesson_id)?.title || "Aula vinculada" : "Material geral do curso"}</p>
                  </div>
                  <span className="rounded-full bg-[#edf2ed] px-3 py-1 text-xs font-semibold text-[#547365]">{statusLabels[material.status]}</span>
                </div>
                <details className="mt-4 border-t border-[#edf0eb] pt-3">
                  <summary className="cursor-pointer text-xs font-semibold text-[#477763]">Editar informações</summary>
                  <form action={updateCourseMaterial} className="mt-4 grid gap-3 md:grid-cols-2"><ResourceSubject subjects={subjects} value={material.subject_id}/>
                    <input type="hidden" name="course_id" value={courseId} />
                    <input type="hidden" name="material_id" value={material.id} />
                    <div>
                      <label htmlFor={`material-edit-title-${material.id}`} className="mb-1 block text-xs font-semibold text-[#53645a]">Título</label>
                      <input id={`material-edit-title-${material.id}`} name="title" required defaultValue={material.title} className="w-full rounded-lg border border-[#dce4dc] px-3 py-2.5 text-sm" />
                    </div>
                    <div>
                      <label htmlFor={`material-edit-lesson-${material.id}`} className="mb-1 block text-xs font-semibold text-[#53645a]">Aula</label>
                      <select id={`material-edit-lesson-${material.id}`} name="lesson_id" defaultValue={material.lesson_id || ""} className="w-full rounded-lg border border-[#dce4dc] bg-white px-3 py-2.5 text-sm">
                        <option value="">Material geral do curso</option>
                        {lessons.map((lesson) => <option key={lesson.id} value={lesson.id}>{lesson.title}</option>)}
                      </select>
                    </div>
                    <div>
                      <label htmlFor={`material-edit-description-${material.id}`} className="mb-1 block text-xs font-semibold text-[#53645a]">Descrição</label>
                      <input id={`material-edit-description-${material.id}`} name="description" defaultValue={material.description || ""} className="w-full rounded-lg border border-[#dce4dc] px-3 py-2.5 text-sm" />
                    </div>
                    <div>
                      <label htmlFor={`material-edit-status-${material.id}`} className="mb-1 block text-xs font-semibold text-[#53645a]">Publicação</label>
                      <select id={`material-edit-status-${material.id}`} name="status" defaultValue={material.status} className="w-full rounded-lg border border-[#dce4dc] bg-white px-3 py-2.5 text-sm">
                        <option value="draft">Rascunho</option><option value="published">Publicado</option><option value="archived">Arquivado</option>
                      </select>
                    </div>
                    <div className="md:col-span-2"><button className="rounded-lg border border-[#cbd8cd] px-4 py-2 text-xs font-semibold text-[#174638] hover:bg-[#f2f6f1]">Salvar alterações</button></div>
                  </form>
                </details>
              </article>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
