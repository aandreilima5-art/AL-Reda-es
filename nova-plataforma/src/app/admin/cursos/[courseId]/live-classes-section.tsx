"use client";
import {ResourceSubject,type CourseSubject} from "@/components/course/subject-manager";


import { useEffect, useState } from "react";
import { createLiveClass, updateLiveClass } from "./live-classes-actions";

type LessonOption = { id: string; title: string };
type LiveClass = {
  id: string;
  title: string;
  description: string | null;
  lesson_id: string | null; subject_id:string|null;
  meeting_url: string;
  starts_at: string;
  ends_at: string | null;
  status: "draft" | "published" | "archived";
};

const labels = { draft: "Rascunho", published: "Publicado", archived: "Arquivado" };

function localDateTime(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

function DateTimeWithOffset({ name, defaultValue, required = false }: { name: string; defaultValue?: string; required?: boolean }) {
  const [offset, setOffset] = useState("0");
  useEffect(() => { setOffset(String(new Date().getTimezoneOffset())); }, []);
  return <><input type="hidden" name={`${name}_timezone_offset`} value={offset} /><input type="datetime-local" name={name} required={required} defaultValue={defaultValue} className="w-full rounded-xl border border-[#dce4dc] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#477763]" /></>;
}

function LiveClassFields({ courseId, lessons, subjects, item }: { courseId: string; subjects:CourseSubject[]; lessons: LessonOption[]; item?: LiveClass }) {
  return (
    <><ResourceSubject subjects={subjects} value={item?.subject_id}/>
      <input type="hidden" name="course_id" value={courseId} />
      {item ? <input type="hidden" name="live_class_id" value={item.id} /> : null}
      <div><label className="mb-1.5 block text-xs font-semibold text-[#53645a]">Título do encontro</label><input name="title" required maxLength={160} defaultValue={item?.title || ""} className="w-full rounded-xl border border-[#dce4dc] px-3 py-2.5 text-sm" /></div>
      <div><label className="mb-1.5 block text-xs font-semibold text-[#53645a]">Aula relacionada (opcional)</label><select name="lesson_id" defaultValue={item?.lesson_id || ""} className="w-full rounded-xl border border-[#dce4dc] bg-white px-3 py-2.5 text-sm"><option value="">Encontro geral do curso</option>{lessons.map((lesson) => <option key={lesson.id} value={lesson.id}>{lesson.title}</option>)}</select></div>
      <div className="md:col-span-2"><label className="mb-1.5 block text-xs font-semibold text-[#53645a]">Descrição</label><textarea name="description" rows={2} defaultValue={item?.description || ""} className="w-full rounded-xl border border-[#dce4dc] px-3 py-2.5 text-sm" /></div>
      <div className="md:col-span-2"><label className="mb-1.5 block text-xs font-semibold text-[#53645a]">Link de acesso (HTTPS)</label><input name="meeting_url" type="url" required defaultValue={item?.meeting_url || ""} placeholder="https://meet.google.com/..." className="w-full rounded-xl border border-[#dce4dc] px-3 py-2.5 text-sm" /></div>
      <div><label className="mb-1.5 block text-xs font-semibold text-[#53645a]">Início</label><DateTimeWithOffset name="starts_at" required defaultValue={item ? localDateTime(item.starts_at) : ""} /></div>
      <div><label className="mb-1.5 block text-xs font-semibold text-[#53645a]">Encerramento (opcional)</label><DateTimeWithOffset name="ends_at" defaultValue={localDateTime(item?.ends_at || null)} /></div>
      <div><label className="mb-1.5 block text-xs font-semibold text-[#53645a]">Publicação</label><select name="status" defaultValue={item?.status || "draft"} className="w-full rounded-xl border border-[#dce4dc] bg-white px-3 py-2.5 text-sm"><option value="draft">Rascunho</option><option value="published">Publicado</option><option value="archived">Arquivado</option></select></div>
      <div className="flex items-end"><button className="rounded-xl bg-[#174638] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#205b49]">{item ? "Salvar alterações" : "Cadastrar encontro"}</button></div>
    </>
  );
}

export function LiveClassesSection({ courseId, lessons, subjects, liveClasses }: { courseId: string; subjects:CourseSubject[]; lessons: LessonOption[]; liveClasses: LiveClass[] }) {
  return (
    <section className="mt-10">
      <div className="mb-4"><p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#668173]">Agenda do curso</p><h2 className="mt-2 text-xl font-semibold text-[#174638]">Aulas ao vivo</h2><p className="mt-1 text-sm text-[#68756d]">Agende encontros, associe-os a aulas e publique os links de acesso para alunos matriculados.</p></div>
      <div className="rounded-2xl border border-[#e1e7df] bg-white p-6 sm:p-8">
        <h3 className="text-base font-semibold text-[#174638]">Novo encontro</h3>
        <form action={createLiveClass} className="mt-5 grid gap-4 md:grid-cols-2"><LiveClassFields courseId={courseId} subjects={subjects} lessons={lessons} /></form>
        <p className="mt-3 text-xs text-[#7b887f]">Os horários são interpretados conforme o fuso horário do dispositivo que preencher o formulário.</p>
      </div>
      <div className="mt-5">
        <div className="mb-3 flex items-center justify-between"><h3 className="text-base font-semibold text-[#174638]">Encontros cadastrados</h3><span className="rounded-full bg-[#e8eee7] px-3 py-1 text-xs font-semibold text-[#547365]">{liveClasses.length} encontros</span></div>
        {liveClasses.length === 0 ? <div className="rounded-2xl border border-dashed border-[#cbd8cd] bg-white/70 p-8 text-center text-sm text-[#68756d]">Nenhum encontro cadastrado neste curso.</div> : <div className="space-y-3">
          {liveClasses.map((item) => <article key={item.id} className="rounded-2xl border border-[#e1e7df] bg-white p-5">
            <div className="flex flex-wrap items-start justify-between gap-3"><div><h4 className="font-semibold text-[#174638]">{item.title}</h4><p className="mt-1 text-xs text-[#7b887f]">{new Date(item.starts_at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}{item.ends_at ? ` – ${new Date(item.ends_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` : ""}</p><p className="mt-1 text-xs text-[#7b887f]">{item.lesson_id ? lessons.find((lesson) => lesson.id === item.lesson_id)?.title || "Aula vinculada" : "Encontro geral do curso"}</p></div><span className="rounded-full bg-[#edf2ed] px-3 py-1 text-xs font-semibold text-[#547365]">{labels[item.status]}</span></div>
            <details className="mt-4 border-t border-[#edf0eb] pt-3"><summary className="cursor-pointer text-xs font-semibold text-[#477763]">Editar encontro</summary><form action={updateLiveClass} className="mt-4 grid gap-3 md:grid-cols-2"><LiveClassFields courseId={courseId} subjects={subjects} lessons={lessons} item={item} /></form></details>
          </article>)}
        </div>}
      </div>
    </section>
  );
}
