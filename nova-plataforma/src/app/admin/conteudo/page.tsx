import { getRequestRoleProfile } from "@/lib/workspace-context";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";
import { deleteDashboardContent, saveDashboardContent } from "./actions";

type Course = { id: string; title: string };
type Post = { id: string; content_type: string; title: string; body: string; course_id: string | null; published: boolean; pinned: boolean; starts_at: string; ends_at: string | null };

function dateValue(value: string | null) {
  if (!value) return "";
  const d = new Date(value);
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

function ContentForm({ post, courses }: { post?: Post; courses: Course[] }) {
  return <form action={saveDashboardContent} className="space-y-3 rounded-2xl border border-[#e1e7df] bg-white p-5">
    {post ? <input type="hidden" name="id" value={post.id}/> : null}
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="block text-sm font-medium text-[#53645a]">Seção<select name="content_type" defaultValue={post?.content_type || "weekly_topic"} className="mt-1 w-full rounded-lg border border-[#dce4dc] bg-white px-3 py-3"><option value="weekly_topic">Tema da semana</option><option value="announcement">Aviso</option></select></label>
      <label className="block text-sm font-medium text-[#53645a]">Título<input name="title" required maxLength={180} defaultValue={post?.title || ""} className="mt-1 w-full rounded-lg border border-[#dce4dc] px-3 py-3" placeholder="Ex.: A importância da vacinação"/></label>
    </div>
    <label className="block text-sm font-medium text-[#53645a]">Exibir para<select name="course_id" defaultValue={post?.course_id || ""} className="mt-1 w-full rounded-lg border border-[#dce4dc] bg-white px-3 py-3"><option value="">Todos os alunos</option>{courses.map(course => <option key={course.id} value={course.id}>{course.title}</option>)}</select><span className="mt-1 block text-xs font-normal text-[#7b887f]">Escolha um curso para restringir esta publicação aos alunos matriculados nele.</span></label>
    <label className="block text-sm font-medium text-[#53645a]">Texto / proposta / informações<textarea name="body" required maxLength={12000} rows={5} defaultValue={post?.body || ""} className="mt-1 w-full rounded-lg border border-[#dce4dc] px-3 py-3" placeholder="Escreva o tema, textos de apoio em formato textual, orientações ou comunicado..."/></label>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="block text-sm font-medium text-[#53645a]">Exibir a partir de<input name="starts_at" type="datetime-local" defaultValue={post ? dateValue(post.starts_at) : ""} className="mt-1 w-full rounded-lg border border-[#dce4dc] px-3 py-3"/></label>
      <label className="block text-sm font-medium text-[#53645a]">Ocultar em (opcional)<input name="ends_at" type="datetime-local" defaultValue={dateValue(post?.ends_at || null)} className="mt-1 w-full rounded-lg border border-[#dce4dc] px-3 py-3"/></label>
    </div>
    <div className="flex flex-wrap gap-5 text-sm text-[#53645a]">
      <label className="flex items-center gap-2"><input type="checkbox" name="published" defaultChecked={post?.published ?? true}/> Publicado</label>
      <label className="flex items-center gap-2"><input type="checkbox" name="pinned" defaultChecked={post?.pinned ?? false}/> Destacar no quadro</label>
    </div>
    <button className="rounded-xl bg-[#174638] px-5 py-3 text-sm font-semibold text-white">{post ? "Salvar alterações" : "Publicar conteúdo"}</button>
  </form>;
}

export default async function AdminContentPage({ searchParams }: { searchParams: Promise<{ saved?: string; deleted?: string }> }) {
  const supabase = await createSupabaseServerClient();
  const user=await getRequestUser();
  if (!user) redirect("/login");
  const profile=await getRequestRoleProfile(user.id);
  if (profile?.role !== "admin") redirect("/");
  const [{ data, error }, { data: courseRows }, params] = await Promise.all([
    supabase.from("dashboard_content").select("*").order("created_at", { ascending: false }),
    supabase.from("courses").select("id,title").order("title", { ascending: true }),
    searchParams
  ]);
  const posts = (data || []) as Post[];
  const courses = (courseRows || []) as Course[];
  return <main className="min-h-screen bg-[#f5f6f1] px-5 py-10 text-[#20382d]"><div className="mx-auto max-w-5xl">
    <Link href="/admin" className="text-sm font-semibold text-[#477763]">← Painel administrativo</Link>
    <div data-rsa-page-title="cluster"><h1 className="mt-7 text-3xl font-semibold text-[#173f33]">Temas e avisos</h1>
    <p className="mt-2 text-sm leading-6 text-[#68756d]">Publique o tema semanal e mantenha os alunos informados sobre marcações, prazos e novidades.</p></div>
    {params.saved ? <p className="mt-5 rounded-xl bg-green-50 p-4 text-sm text-green-800">Publicação salva.</p> : null}
    {params.deleted ? <p className="mt-5 rounded-xl bg-green-50 p-4 text-sm text-green-800">Publicação excluída.</p> : null}
    {error ? <p className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-700">Não foi possível carregar as publicações: {error.message}</p> : null}
    <section className="mt-8"><h2 className="mb-3 text-xl font-semibold text-[#174638]">Nova publicação</h2><ContentForm courses={courses}/></section>
    <section className="mt-10"><h2 className="mb-3 text-xl font-semibold text-[#174638]">Publicações existentes</h2>
      {posts.length === 0 ? <p className="rounded-xl border border-dashed border-[#cbd8cd] bg-white p-6 text-sm text-[#68756d]">Ainda não há temas ou avisos cadastrados.</p> : <div className="space-y-5">{posts.map(post => <article key={post.id} className="rounded-2xl border border-[#e1e7df] bg-white p-5">
        <div className="mb-3 flex flex-wrap items-center gap-2"><span className="rounded-full bg-[#edf3ed] px-3 py-1 text-xs font-semibold text-[#315343]">{post.content_type === "weekly_topic" ? "Tema da semana" : "Aviso"}</span><span className={post.published ? "text-xs font-semibold text-green-700" : "text-xs font-semibold text-amber-700"}>{post.published ? "Publicado" : "Rascunho"}</span>{post.pinned ? <span className="text-xs font-semibold text-[#477763]">Destaque</span> : null}</div>
        <details><summary className="cursor-pointer text-lg font-semibold text-[#174638]">{post.title} <span className="text-xs font-normal text-[#7b887f]">· editar</span></summary><div className="mt-4"><ContentForm post={post} courses={courses}/></div></details>
        <p className="mt-3 line-clamp-2 whitespace-pre-wrap text-sm text-[#68756d]">{post.body}</p>
        <form action={deleteDashboardContent} className="mt-4"><input type="hidden" name="id" value={post.id}/><button className="text-sm font-semibold text-red-700">Excluir publicação</button></form>
      </article>)}</div>}
    </section>
  </div></main>;
}
