import {ResourceSubject,type CourseSubject} from "@/components/course/subject-manager";
import { instructorCreateMaterial, instructorUpdateMaterial } from "./materials-actions";

type LessonOption = { id: string; title: string };
type Material = {
  id: string; title: string; description: string | null; lesson_id: string | null; subject_id:string|null;
  storage_path: string | null; external_url: string | null; mime_type: string | null;
  file_size_bytes: number | null; status: "draft" | "published" | "archived";
};
const labels = { draft: "Rascunho", published: "Publicado", archived: "Arquivado" };
function size(bytes: number | null) {
  if (!bytes) return "Tamanho não informado";
  return bytes < 1048576 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1048576).toFixed(1)} MB`;
}

export function InstructorMaterialsSection({ courseId, subjects, lessons, materials }: {
  courseId: string; subjects:CourseSubject[]; lessons: LessonOption[]; materials: Material[];
}) {
  return <section className="mt-10">
    <div className="mb-4"><p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#668173]">Biblioteca do curso</p>
      <h2 className="mt-2 text-xl font-semibold text-[#174638]">Materiais didáticos</h2>
      <p className="mt-1 text-sm text-[#68756d]">Envie arquivos privados ou cadastre links HTTPS. A exclusão continua exclusiva do administrador.</p></div>
    <div className="rounded-2xl border border-[#e1e7df] bg-white p-6">
      <h3 className="font-semibold text-[#174638]">Adicionar material</h3>
      <form action={instructorCreateMaterial} encType="multipart/form-data" className="mt-4 grid gap-3 md:grid-cols-2"><ResourceSubject subjects={subjects}/>
        <input type="hidden" name="course_id" value={courseId}/>
        <input name="title" required maxLength={160} placeholder="Título do material" className="rounded-xl border border-[#dce4dc] px-3 py-3 text-sm"/>
        <select name="lesson_id" defaultValue="" className="rounded-xl border border-[#dce4dc] bg-white px-3 py-3 text-sm">
          <option value="">Material geral do curso</option>{lessons.map(l => <option key={l.id} value={l.id}>{l.title}</option>)}
        </select>
        <textarea name="description" rows={2} placeholder="Descrição (opcional)" className="rounded-xl border border-[#dce4dc] px-3 py-3 text-sm md:col-span-2"/>
        <label className="text-xs font-medium text-[#53645a]">Arquivo (máximo 25 MB)
          <input name="file" type="file" accept=".pdf,.jpg,.jpeg,.png,.txt,.doc,.docx" className="mt-1 block w-full rounded-lg border border-[#dce4dc] bg-white p-2 text-sm"/>
        </label>
        <label className="text-xs font-medium text-[#53645a]">Link do Google Drive ou externo HTTPS
          <input name="external_url" type="url" placeholder="Cole aqui o link de compartilhamento do Drive" className="mt-1 block w-full rounded-lg border border-[#dce4dc] px-3 py-3 text-sm"/>
        </label>
        <select name="status" defaultValue="draft" className="rounded-xl border border-[#dce4dc] bg-white px-3 py-3 text-sm">
          <option value="draft">Rascunho</option><option value="published">Publicado</option><option value="archived">Arquivado</option>
        </select>
        <button className="rounded-xl bg-[#174638] px-5 py-3 text-sm font-semibold text-white">Salvar material</button>
      </form>
    </div>
    <div className="mt-5 space-y-3">
      <h3 className="font-semibold text-[#174638]">Materiais cadastrados ({materials.length})</h3>
      {materials.length === 0 ? <p className="rounded-xl border border-dashed border-[#cbd8cd] p-6 text-sm text-[#68756d]">Nenhum material cadastrado.</p> : materials.map(m =>
        <article key={m.id} className="rounded-xl border border-[#e1e7df] bg-white p-5">
          <div className="flex flex-wrap justify-between gap-2"><div><h4 className="font-semibold text-[#174638]">{m.title}</h4>
            <p className="mt-1 text-xs text-[#7b887f]">{m.storage_path ? "Arquivo privado" : "Link externo"} · {size(m.file_size_bytes)}{m.mime_type ? ` · ${m.mime_type}` : ""}</p>
            <p className="mt-1 text-xs text-[#7b887f]">{m.lesson_id ? lessons.find(l => l.id === m.lesson_id)?.title || "Aula vinculada" : "Material geral do curso"}</p>
          </div><span className="rounded-full bg-[#edf2ed] px-3 py-1 text-xs font-semibold text-[#547365]">{labels[m.status]}</span></div>
          <details className="mt-3 border-t border-[#edf0eb] pt-3"><summary className="cursor-pointer text-xs font-semibold text-[#477763]">Editar material</summary>
            <form action={instructorUpdateMaterial} className="mt-3 grid gap-3 md:grid-cols-2"><ResourceSubject subjects={subjects} value={m.subject_id}/>
              <input type="hidden" name="course_id" value={courseId}/><input type="hidden" name="material_id" value={m.id}/>
              <input name="title" required defaultValue={m.title} aria-label="Título" className="rounded-lg border border-[#dce4dc] px-3 py-2 text-sm"/>
              <select name="lesson_id" defaultValue={m.lesson_id || ""} className="rounded-lg border border-[#dce4dc] bg-white px-3 py-2 text-sm">
                <option value="">Material geral do curso</option>{lessons.map(l => <option key={l.id} value={l.id}>{l.title}</option>)}
              </select>
              <input name="description" defaultValue={m.description || ""} aria-label="Descrição" className="rounded-lg border border-[#dce4dc] px-3 py-2 text-sm"/>
              <select name="status" defaultValue={m.status} className="rounded-lg border border-[#dce4dc] bg-white px-3 py-2 text-sm">
                <option value="draft">Rascunho</option><option value="published">Publicado</option><option value="archived">Arquivado</option>
              </select>
              <button className="rounded-lg border border-[#cbd8cd] px-4 py-2 text-xs font-semibold text-[#174638] md:col-span-2">Salvar alterações</button>
            </form>
          </details>
        </article>)}
    </div>
  </section>;
}
