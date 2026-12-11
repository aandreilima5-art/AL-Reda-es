import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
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
  const { data: { user } } = await supabase.auth.getUser();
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
    <main className="min-h-screen bg-[#f5f6f1] text-[#20382d]">
      <header className="border-b border-[#e1e7df] bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-5">
          <Link href="/admin" className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#174638] text-sm font-semibold text-[#f3f1e9]">AM</span>
            <span className="text-sm font-semibold text-[#174638]">Painel administrativo</span>
          </Link>
          <Link href="/admin" className="text-sm font-medium text-[#547365] hover:text-[#174638]">Voltar ao painel</Link>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-6 py-10">\n        <div className="mb-6 flex justify-end"><Link href="/admin/visual" className="rounded-xl border border-[#cbd8cd] bg-white px-4 py-2.5 text-sm font-semibold text-[#174638]">Personalizar fundo geral →</Link></div>
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#668173]">Gestão acadêmica</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#173f33]">Cursos</h1>
        <p className="mt-2 text-sm leading-6 text-[#68756d]">Cadastre cursos independentes, organize sua disponibilidade e controle o que aparece no catálogo.</p>

        <section className="mt-8 rounded-2xl border border-[#e1e7df] bg-white p-6 sm:p-8">
          <h2 className="text-lg font-semibold text-[#174638]">Novo curso</h2>
          <p className="mt-1 text-sm text-[#68756d]">O curso será criado como rascunho por padrão.</p>
          <form action={saveCourse} className="mt-6 grid gap-5 md:grid-cols-2">
            <div>
              <label htmlFor="new-title" className="mb-2 block text-sm font-medium">Nome do curso</label>
              <input id="new-title" name="title" required maxLength={120} placeholder="Ex.: Redação para FPS" className="w-full rounded-xl border border-[#dce4dc] px-4 py-3 text-sm outline-none focus:border-[#477763]" />
            </div>
            <div>
              <label htmlFor="new-slug" className="mb-2 block text-sm font-medium">Endereço (opcional)</label>
              <input id="new-slug" name="slug" placeholder="redacao-para-fps" className="w-full rounded-xl border border-[#dce4dc] px-4 py-3 text-sm outline-none focus:border-[#477763]" />
            </div>
            <div className="md:col-span-2">
              <label htmlFor="new-description" className="mb-2 block text-sm font-medium">Descrição</label>
              <textarea id="new-description" name="description" rows={3} placeholder="Apresente o curso e o que o aluno encontrará nele." className="w-full rounded-xl border border-[#dce4dc] px-4 py-3 text-sm outline-none focus:border-[#477763]" />
            </div>
            <div>
              <label htmlFor="new-start" className="mb-2 block text-sm font-medium">Data de início (opcional)</label>
              <input id="new-start" name="starts_at" type="date" className="w-full rounded-xl border border-[#dce4dc] px-4 py-3 text-sm outline-none focus:border-[#477763]" />
            </div>
            <div>
              <label htmlFor="new-end" className="mb-2 block text-sm font-medium">Data de encerramento (opcional)</label>
              <input id="new-end" name="ends_at" type="date" className="w-full rounded-xl border border-[#dce4dc] px-4 py-3 text-sm outline-none focus:border-[#477763]" />
            </div>
            <div className="md:col-span-2">
              <button type="submit" className="rounded-xl bg-[#174638] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#205b49]">Cadastrar curso</button>
            </div>
          </form>
        </section>

        <section className="mt-10">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-semibold text-[#174638]">Cursos cadastrados</h2>
            <span className="rounded-full bg-[#e8eee7] px-3 py-1 text-xs font-semibold text-[#547365]">{courses.length} {courses.length === 1 ? "curso" : "cursos"}</span>
          </div>

          {error ? (
            <p className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">Não foi possível carregar os cursos: {error.message}</p>
          ) : courses.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#cbd8cd] bg-white/70 p-10 text-center">
              <p className="font-medium text-[#174638]">Nenhum curso cadastrado ainda.</p>
              <p className="mt-1 text-sm text-[#68756d]">Use o formulário acima para criar o primeiro curso.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {courses.map((course) => (
                <article key={course.id} className="rounded-2xl border border-[#e1e7df] bg-white p-6">
                  <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-base font-semibold text-[#174638]">{course.title}</h3>
                      <p className="mt-1 text-xs text-[#849087]">/{course.slug}</p>
                      <Link href={`/admin/cursos/${course.id}`} className="mt-3 inline-flex rounded-lg bg-[#edf2ed] px-3 py-2 text-xs font-semibold text-[#315e49] hover:bg-[#e2ebe3]">Gerenciar módulos e aulas →</Link>
                    </div>
                    <span className={`rounded-full px-3 py-1 text-xs font-semibold ${
                      course.status === "published" ? "bg-[#e5f1e9] text-[#276044]" :
                      course.status === "archived" ? "bg-[#edf0ed] text-[#69756d]" :
                      "bg-[#f7f0df] text-[#8a6a25]"
                    }`}>{statusLabels[course.status]}</span>
                  </div>
                  <form action={saveCourseCover} className="mb-5 grid gap-3 rounded-xl bg-[#f7f8f5] p-4 sm:grid-cols-[180px_1fr] sm:items-center">\n                    <div className="h-28 overflow-hidden rounded-lg bg-[#e9eee8]">{course.cover_path ? <img src={supabase.storage.from("platform-visuals").getPublicUrl(course.cover_path).data.publicUrl} alt={`Capa de ${course.title}`} className="h-full w-full object-cover" /> : <div className="flex h-full items-center justify-center text-xs text-[#849087]">Sem capa</div>}</div>\n                    <div><input type="hidden" name="course_id" value={course.id} /><label htmlFor={`cover-${course.id}`} className="mb-2 block text-xs font-semibold text-[#53645a]">Imagem de capa (JPG, PNG ou WEBP; até 8 MB)</label><input id={`cover-${course.id}`} name="cover" type="file" accept="image/jpeg,image/png,image/webp" required className="block w-full text-xs" /><button className="mt-3 rounded-lg bg-[#174638] px-4 py-2 text-xs font-semibold text-white">Salvar capa</button></div>\n                  </form>\n                  <form action={saveCourse} className="grid gap-4 md:grid-cols-2">
                    <input type="hidden" name="id" value={course.id} />
                    <div>
                      <label htmlFor={`title-${course.id}`} className="mb-2 block text-xs font-semibold text-[#53645a]">Nome</label>
                      <input id={`title-${course.id}`} name="title" required maxLength={120} defaultValue={course.title} className="w-full rounded-xl border border-[#dce4dc] px-3 py-2.5 text-sm outline-none focus:border-[#477763]" />
                    </div>
                    <div>
                      <label htmlFor={`slug-${course.id}`} className="mb-2 block text-xs font-semibold text-[#53645a]">Endereço</label>
                      <input id={`slug-${course.id}`} name="slug" required defaultValue={course.slug} className="w-full rounded-xl border border-[#dce4dc] px-3 py-2.5 text-sm outline-none focus:border-[#477763]" />
                    </div>
                    <div className="md:col-span-2">
                      <label htmlFor={`description-${course.id}`} className="mb-2 block text-xs font-semibold text-[#53645a]">Descrição</label>
                      <textarea id={`description-${course.id}`} name="description" rows={2} defaultValue={course.description || ""} className="w-full rounded-xl border border-[#dce4dc] px-3 py-2.5 text-sm outline-none focus:border-[#477763]" />
                    </div>
                    <div>
                      <label htmlFor={`status-${course.id}`} className="mb-2 block text-xs font-semibold text-[#53645a]">Status</label>
                      <select id={`status-${course.id}`} name="status" defaultValue={course.status} className="w-full rounded-xl border border-[#dce4dc] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#477763]">
                        <option value="draft">Rascunho</option>
                        <option value="published">Publicado</option>
                        <option value="archived">Arquivado</option>
                      </select>
                    </div>
                    <div className="flex items-end pb-2">
                      <label className="flex items-center gap-2 text-sm text-[#53645a]">
                        <input type="checkbox" name="is_listed" defaultChecked={course.is_listed} className="h-4 w-4 accent-[#174638]" />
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
                      <button type="submit" className="rounded-xl border border-[#cbd8cd] px-4 py-2.5 text-sm font-semibold text-[#174638] transition hover:bg-[#f2f6f1]">Salvar alterações</button>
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
