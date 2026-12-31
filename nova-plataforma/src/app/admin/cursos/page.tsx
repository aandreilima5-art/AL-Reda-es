import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";
import { saveCourse, saveCourseCover } from "./actions";

type Course = {
  id: string;
  title: string;
  slug: string;
  description: string | null;
  cover_path: string | null;
  status: "draft" | "published" | "archived";
  is_listed: boolean;
  starts_at: string | null;
  ends_at: string | null;
  created_at: string;
};

function dateValue(value: string | null) {
  if (!value) return "";
  return new Date(value).toISOString().slice(0, 10);
}

const statusLabels = {
  draft: "Rascunho",
  published: "Publicado",
  archived: "Arquivado"
};

export default async function AdminCoursesPage() {
  const supabase = await createSupabaseServerClient();
  const user=await getRequestUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();
  if (profile?.role !== "admin") redirect("/");

  const { data, error } = await supabase
    .from("courses")
    .select("id,title,slug,description,cover_path,status,is_listed,starts_at,ends_at,created_at")
    .order("created_at", { ascending: false });

  const courses = (data || []) as Course[];

  return (
    <main className="min-h-screen bg-[#071b2d] text-slate-100">
      <header className="border-b border-white/10 bg-[#0b2338]">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-5">
          <Link href="/admin" className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#20d6a0] to-[#a78bfa] text-sm font-black text-[#082337]">AM</span>
            <span className="text-sm font-semibold text-white">Painel administrativo</span>
          </Link>
          <Link href="/admin" className="text-sm font-medium text-slate-300 hover:text-[#69f0c4]">Voltar ao painel</Link>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-5 py-8 sm:px-6 sm:py-10">         <div className="mb-6 flex justify-end"><Link href="/admin/visual" className="rounded-xl border border-white/10 bg-[#102b43] px-4 py-2.5 text-sm font-semibold text-slate-200 hover:border-[#20d6a0]/40">Personalizar fundo geral →</Link></div>
        <div data-rsa-page-title="group" className="relative isolate overflow-hidden rounded-[2rem] border border-[#20d6a0]/20 bg-[linear-gradient(115deg,#102f49,#10263e_60%,#292448)] p-7 shadow-[0_24px_70px_rgba(0,0,0,.25)] sm:p-9"><div className="pointer-events-none absolute -right-16 -top-24 -z-10 h-72 w-72 rounded-full bg-[#20d6a0]/15 blur-3xl"/><div className="pointer-events-none absolute bottom-[-7rem] right-1/3 -z-10 h-64 w-64 rounded-full bg-[#a78bfa]/20 blur-3xl"/><p className="text-[11px] font-bold uppercase tracking-[.24em] text-[#69f0c4]">Central de gestão acadêmica</p>
        <h1 className="mt-3 text-3xl font-black tracking-tight text-white sm:text-4xl">Cursos</h1>
        <p className="mt-3 max-w-2xl text-sm leading-7 text-slate-300">Crie experiências de aprendizagem, personalize as capas e organize aulas, materiais e encontros em um só lugar.</p><div className="mt-6 flex flex-wrap gap-2"><span className="rounded-full border border-white/15 bg-white/[.06] px-3 py-2 text-xs font-semibold text-slate-200">✦ Gestão de cursos</span><span className="rounded-full border border-white/15 bg-white/[.06] px-3 py-2 text-xs font-semibold text-slate-200">Conteúdo e materiais</span><span className="rounded-full border border-white/15 bg-white/[.06] px-3 py-2 text-xs font-semibold text-slate-200">Publicação controlada</span></div></div>

        <section className="mt-8 rounded-[1.7rem] border border-[#20d6a0]/20 bg-[#102b43] p-6 shadow-[0_18px_50px_rgba(0,0,0,.2)] sm:p-8">
          <h2 className="text-lg font-bold text-white">Novo curso</h2>
          <p className="mt-1 text-sm text-slate-400">O curso será criado como rascunho por padrão.</p>
          <form action={saveCourse} className="mt-6 grid gap-5 md:grid-cols-2">
            <div>
              <label htmlFor="new-title" className="mb-2 block text-sm font-semibold text-slate-300">Nome do curso</label>
              <input id="new-title" name="title" required maxLength={120} placeholder="Ex.: Redação para FPS" className="w-full rounded-xl border border-white/10 bg-[#081f33] px-4 py-3 text-sm text-white outline-none placeholder:text-slate-500 focus:border-[#20d6a0]" />
            </div>
            <div>
              <label htmlFor="new-slug" className="mb-2 block text-sm font-semibold text-slate-300">Endereço (opcional)</label>
              <input id="new-slug" name="slug" placeholder="redacao-para-fps" className="w-full rounded-xl border border-white/10 bg-[#081f33] px-4 py-3 text-sm text-white outline-none placeholder:text-slate-500 focus:border-[#20d6a0]" />
            </div>
            <div className="md:col-span-2">
              <label htmlFor="new-description" className="mb-2 block text-sm font-medium">Descrição</label>
              <textarea id="new-description" name="description" rows={3} placeholder="Apresente o curso e o que o aluno encontrará nele." className="w-full rounded-xl border border-white/10 bg-[#081f33] px-4 py-3 text-sm text-white outline-none placeholder:text-slate-500 focus:border-[#20d6a0]" />
            </div>
            <div>
              <label htmlFor="new-start" className="mb-2 block text-sm font-medium">Data de início (opcional)</label>
              <input id="new-start" name="starts_at" type="date" className="w-full rounded-xl border border-[#dce4dc] px-4 py-3 text-sm outline-none focus:border-[#477763]" />
            </div>
            <div>
              <label htmlFor="new-end" className="mb-2 block text-sm font-medium">Data de encerramento (opcional)</label>
              <input id="new-end" name="ends_at" type="date" className="w-full rounded-xl border border-[#dce4dc] px-4 py-3 text-sm outline-none focus:border-[#477763]" />
            </div>
            <div>
              <label htmlFor="new-status" className="mb-2 block text-sm font-medium">Publicação</label>
              <select id="new-status" name="status" defaultValue="published" className="w-full rounded-xl border border-white/10 bg-[#081f33] px-4 py-3 text-sm text-white">
                <option value="draft">Rascunho (não aparece no catálogo)</option>
                <option value="published">Publicado</option>
              </select>
            </div>
            <div className="flex items-center">
              <label className="flex items-center gap-2 text-sm text-slate-300">
                <input type="checkbox" name="is_listed" defaultChecked className="h-4 w-4 accent-[#20d6a0]" />
                Exibir automaticamente na página de planos
              </label>
            </div>
            <div className="md:col-span-2">
              <button type="submit" className="rounded-xl bg-[#20d6a0] px-5 py-3 text-sm font-extrabold text-[#06283a] shadow-lg shadow-[#20d6a0]/10 transition hover:bg-[#69f0c4]">Cadastrar curso</button>
            </div>
          </form>
        </section>

        <section className="mt-10">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-bold text-white">Cursos cadastrados</h2>
            <span className="rounded-full border border-[#20d6a0]/25 bg-[#20d6a0]/10 px-3 py-1.5 text-xs font-bold text-[#69f0c4]">{courses.length} {courses.length === 1 ? "curso" : "cursos"}</span>
          </div>

          {error ? (
            <p className="rounded-xl border border-red-400/20 bg-red-950/40 p-4 text-sm text-red-200">Não foi possível carregar os cursos: {error.message}</p>
          ) : courses.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/15 bg-[#102b43] p-10 text-center">
              <p className="font-semibold text-white">Nenhum curso cadastrado ainda.</p>
              <p className="mt-1 text-sm text-slate-400">Use o formulário acima para criar o primeiro curso.</p>
            </div>
          ) : (
            <div className="grid gap-5 lg:grid-cols-2">
              {courses.map((course) => (
                <article key={course.id} className="overflow-hidden rounded-[1.6rem] border border-white/10 bg-[#102b43] p-5 shadow-[0_18px_48px_rgba(0,0,0,.2)] sm:p-6">
                  <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-xl font-bold text-white">{course.title}</h3>
                      <p className="mt-1 text-xs text-slate-400">/{course.slug}</p>
                      <Link href={`/admin/cursos/${course.id}`} className="mt-3 inline-flex rounded-lg border border-[#20d6a0]/25 bg-[#20d6a0]/10 px-3 py-2 text-xs font-bold text-[#69f0c4] transition hover:bg-[#20d6a0]/20">Gerenciar módulos e aulas →</Link>
                    </div>
                    <span className={`rounded-full px-3 py-1 text-xs font-semibold ${
                      course.status === "published" ? "border-emerald-400/20 bg-emerald-400/10 text-emerald-300" :
                      course.status === "archived" ? "border-slate-400/20 bg-slate-400/10 text-slate-300" :
                      "border-amber-400/20 bg-amber-400/10 text-amber-300"
                    }`}>{statusLabels[course.status]}</span>
                  </div>
                  <form action={saveCourseCover} className="mb-5 grid gap-4 rounded-2xl border border-white/10 bg-[#081f33]/80 p-4 sm:grid-cols-[180px_1fr] sm:items-center">                     <div className="h-28 overflow-hidden rounded-lg bg-[#132f48]">{course.cover_path ? <img src={supabase.storage.from("platform-visuals").getPublicUrl(course.cover_path).data.publicUrl} alt={`Capa de ${course.title}`} className="h-full w-full object-cover" /> : <div className="flex h-full items-center justify-center text-xs text-slate-400">Sem capa</div>}</div>                     <div><input type="hidden" name="course_id" value={course.id} /><label htmlFor={`cover-${course.id}`} className="mb-2 block text-xs font-semibold text-slate-300">Imagem de capa (JPG, PNG ou WEBP; até 8 MB)</label><input id={`cover-${course.id}`} name="cover" type="file" accept="image/jpeg,image/png,image/webp" required className="block w-full text-xs text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-[#173a55] file:px-3 file:py-2 file:text-xs file:font-semibold file:text-[#b8d5e5]" /><button className="mt-3 rounded-lg bg-[#20d6a0] px-4 py-2 text-xs font-extrabold text-[#06283a]">Salvar capa</button></div>                   </form>                   <form action={saveCourse} className="grid gap-4 md:grid-cols-2">
                    <input type="hidden" name="id" value={course.id} />
                    <div>
                      <label htmlFor={`title-${course.id}`} className="mb-2 block text-xs font-semibold text-slate-300">Nome</label>
                      <input id={`title-${course.id}`} name="title" required maxLength={120} defaultValue={course.title} className="w-full rounded-xl border border-white/10 bg-[#081f33] px-3 py-2.5 text-sm text-white outline-none focus:border-[#20d6a0]" />
                    </div>
                    <div>
                      <label htmlFor={`slug-${course.id}`} className="mb-2 block text-xs font-semibold text-[#53645a]">Endereço</label>
                      <input id={`slug-${course.id}`} name="slug" required defaultValue={course.slug} className="w-full rounded-xl border border-white/10 bg-[#081f33] px-3 py-2.5 text-sm text-white outline-none focus:border-[#20d6a0]" />
                    </div>
                    <div className="md:col-span-2">
                      <label htmlFor={`description-${course.id}`} className="mb-2 block text-xs font-semibold text-[#53645a]">Descrição</label>
                      <textarea id={`description-${course.id}`} name="description" rows={2} defaultValue={course.description || ""} className="w-full rounded-xl border border-[#dce4dc] px-3 py-2.5 text-sm outline-none focus:border-[#477763]" />
                    </div>
                    <div>
                      <label htmlFor={`status-${course.id}`} className="mb-2 block text-xs font-semibold text-[#53645a]">Status</label>
                      <select id={`status-${course.id}`} name="status" defaultValue={course.status} className="w-full rounded-xl border border-white/10 bg-[#081f33] px-3 py-2.5 text-sm text-white outline-none focus:border-[#20d6a0]">
                        <option value="draft">Rascunho</option>
                        <option value="published">Publicado</option>
                        <option value="archived">Arquivado</option>
                      </select>
                    </div>
                    <div className="flex items-end pb-2">
                      <label className="flex items-center gap-2 text-sm text-slate-300">
                        <input type="checkbox" name="is_listed" defaultChecked={course.is_listed} className="h-4 w-4 accent-[#20d6a0]" />
                        Exibir no catálogo público
                      </label>
                    </div>
                    <div>
                      <label htmlFor={`start-${course.id}`} className="mb-2 block text-xs font-semibold text-[#53645a]">Início</label>
                      <input id={`start-${course.id}`} name="starts_at" type="date" defaultValue={dateValue(course.starts_at)} className="w-full rounded-xl border border-[#dce4dc] px-3 py-2.5 text-sm outline-none focus:border-[#477763]" />
                    </div>
                    <div>
                      <label htmlFor={`end-${course.id}`} className="mb-2 block text-xs font-semibold text-[#53645a]">Encerramento</label>
                      <input id={`end-${course.id}`} name="ends_at" type="date" defaultValue={dateValue(course.ends_at)} className="w-full rounded-xl border border-[#dce4dc] px-3 py-2.5 text-sm outline-none focus:border-[#477763]" />
                    </div>
                    <div className="md:col-span-2">
                      <button type="submit" className="rounded-xl rounded-xl border border-[#20d6a0]/30 bg-[#20d6a0]/10 px-4 py-2.5 text-sm font-bold text-[#69f0c4] transition hover:bg-[#20d6a0]/20">Salvar alterações</button>
                    </div>
                  </form>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
