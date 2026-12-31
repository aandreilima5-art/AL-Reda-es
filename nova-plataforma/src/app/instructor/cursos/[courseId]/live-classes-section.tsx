"use client";
import {ResourceSubject,type CourseSubject} from "@/components/course/subject-manager";


import { instructorCreateLiveClass, instructorUpdateLiveClass } from "./live-classes-actions";

type LessonOption = { id: string; title: string };
type LiveClass = {
  id: string; title: string; description: string | null; lesson_id: string | null; subject_id:string|null;
  meeting_url: string; starts_at: string; ends_at: string | null;
  status: "draft" | "published" | "archived";
};
const labels = { draft: "Rascunho", published: "Publicado", archived: "Arquivado" };
function localInput(iso: string | null) {
  if (!iso) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Recife", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  }).formatToParts(new Date(iso));
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}T${values.hour}:${values.minute}`;
}
function TimezoneOffset() {
  // Os horários da plataforma são apresentados e armazenados no fuso de Recife (UTC-3).
  return <input type="hidden" name="timezone_offset" value="180"/>;
}
export function InstructorLiveClassesSection({ courseId, subjects, lessons, liveClasses }: {
  courseId: string; subjects:CourseSubject[]; lessons: LessonOption[]; liveClasses: LiveClass[];
}) {
  return <section className="mt-10">
    <div className="mb-4"><p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#668173]">Encontros síncronos</p>
      <h2 className="mt-2 text-xl font-semibold text-[#174638]">Aulas ao vivo</h2>
      <p className="mt-1 text-sm text-[#68756d]">Cadastre o link, horário e publicação. A exclusão permanece exclusiva do administrador.</p></div>
    <div className="rounded-2xl border border-[#e1e7df] bg-white p-6">
      <h3 className="font-semibold text-[#174638]">Agendar encontro</h3>
      <form action={instructorCreateLiveClass} className="mt-4 grid gap-3 md:grid-cols-2"><ResourceSubject subjects={subjects}/>
        <input type="hidden" name="course_id" value={courseId}/><TimezoneOffset/>
        <input name="title" required maxLength={160} placeholder="Título do encontro" className="rounded-xl border border-[#dce4dc] px-3 py-3 text-sm"/>
        <select name="lesson_id" defaultValue="" className="rounded-xl border border-[#dce4dc] bg-white px-3 py-3 text-sm"><option value="">Sem aula vinculada</option>{lessons.map(l => <option key={l.id} value={l.id}>{l.title}</option>)}</select>
        <label className="text-xs font-medium text-[#53645a]">Início<input name="starts_at" type="datetime-local" required className="mt-1 block w-full rounded-lg border border-[#dce4dc] px-3 py-3 text-sm"/></label>
        <label className="text-xs font-medium text-[#53645a]">Encerramento (opcional)<input name="ends_at" type="datetime-local" className="mt-1 block w-full rounded-lg border border-[#dce4dc] px-3 py-3 text-sm"/></label>
        <input name="meeting_url" type="url" required placeholder="Link da reunião (HTTPS)" className="rounded-xl border border-[#dce4dc] px-3 py-3 text-sm"/>
        <select name="status" defaultValue="draft" className="rounded-xl border border-[#dce4dc] bg-white px-3 py-3 text-sm"><option value="draft">Rascunho</option><option value="published">Publicado</option><option value="archived">Arquivado</option></select>
        <textarea name="description" rows={2} placeholder="Orientações (opcional)" className="rounded-xl border border-[#dce4dc] px-3 py-3 text-sm md:col-span-2"/>
        <button className="rounded-xl bg-[#174638] px-5 py-3 text-sm font-semibold text-white md:col-span-2">Salvar encontro</button>
      </form>
    </div>
    <div className="mt-5 space-y-3"><h3 className="font-semibold text-[#174638]">Encontros cadastrados ({liveClasses.length})</h3>
      {liveClasses.length === 0 ? <p className="rounded-xl border border-dashed border-[#cbd8cd] p-6 text-sm text-[#68756d]">Nenhum encontro cadastrado.</p> : liveClasses.map(item =>
        <article key={item.id} className="rounded-xl border border-[#e1e7df] bg-white p-5">
          <div className="flex flex-wrap justify-between gap-2"><div><h4 className="font-semibold text-[#174638]">{item.title}</h4>
            <p className="mt-1 text-xs text-[#7b887f]">{new Date(item.starts_at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Recife" })}{item.ends_at ? ` – ${new Date(item.ends_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Recife" })}` : ""}</p>
            <a href={item.meeting_url} target="_blank" rel="noreferrer" className="mt-1 inline-block text-xs font-semibold text-[#477763] underline">Abrir link da reunião</a>
          </div><span className="rounded-full bg-[#edf2ed] px-3 py-1 text-xs font-semibold text-[#547365]">{labels[item.status]}</span></div>
          <details className="mt-3 border-t border-[#edf0eb] pt-3"><summary className="cursor-pointer text-xs font-semibold text-[#477763]">Editar encontro</summary>
            <form action={instructorUpdateLiveClass} className="mt-3 grid gap-3 md:grid-cols-2"><ResourceSubject subjects={subjects} value={item.subject_id}/>
              <input type="hidden" name="course_id" value={courseId}/><input type="hidden" name="live_class_id" value={item.id}/><TimezoneOffset/>
              <input name="title" required defaultValue={item.title} aria-label="Título" className="rounded-lg border border-[#dce4dc] px-3 py-2 text-sm"/>
              <select name="lesson_id" defaultValue={item.lesson_id || ""} className="rounded-lg border border-[#dce4dc] bg-white px-3 py-2 text-sm"><option value="">Sem aula vinculada</option>{lessons.map(l => <option key={l.id} value={l.id}>{l.title}</option>)}</select>
              <label className="text-xs font-medium text-[#53645a]">Início<input name="starts_at" type="datetime-local" required defaultValue={localInput(item.starts_at)} className="mt-1 block w-full rounded-lg border border-[#dce4dc] px-3 py-2 text-sm"/></label>
              <label className="text-xs font-medium text-[#53645a]">Encerramento<input name="ends_at" type="datetime-local" defaultValue={localInput(item.ends_at)} className="mt-1 block w-full rounded-lg border border-[#dce4dc] px-3 py-2 text-sm"/></label>
              <input name="meeting_url" type="url" required defaultValue={item.meeting_url} aria-label="Link da reunião" className="rounded-lg border border-[#dce4dc] px-3 py-2 text-sm"/>
              <select name="status" defaultValue={item.status} className="rounded-lg border border-[#dce4dc] bg-white px-3 py-2 text-sm"><option value="draft">Rascunho</option><option value="published">Publicado</option><option value="archived">Arquivado</option></select>
              <textarea name="description" defaultValue={item.description || ""} rows={2} placeholder="Orientações" className="rounded-lg border border-[#dce4dc] px-3 py-2 text-sm md:col-span-2"/>
              <button className="rounded-lg border border-[#cbd8cd] px-4 py-2 text-xs font-semibold text-[#174638] md:col-span-2">Salvar alterações</button>
            </form>
          </details>
        </article>)}
    </div>
  </section>;
}
