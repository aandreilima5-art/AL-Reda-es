import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type Enrollment = {
  id: string; course_id: string; status: string; starts_at: string; ends_at: string | null;
  courses: { id: string; title: string; slug: string; description: string | null; cover_path: string | null } | null;
};

export default async function StudentDashboardPage() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile, error: profileError } = await supabase.from("profiles")
    .select("full_name,role").eq("id", user.id).single();
  if (profileError || profile?.role !== "student") redirect("/");
  const { data: rows, error } = await supabase.from("course_enrollments")
    .select("id,course_id,status,starts_at,ends_at,courses(id,title,slug,description,cover_path)")
    .eq("student_id", user.id).eq("status", "active").order("created_at", { ascending: false });
  const { data: dashboardPosts, error: dashboardError } = await supabase.from("dashboard_content")
    .select("id,content_type,title,body,pinned,starts_at,course_id")
    .eq("published", true)
    .order("pinned", { ascending: false })
    .order("starts_at", { ascending: false });
  const posts = dashboardPosts || [];
  const weeklyTopic = posts.find(post => post.content_type === "weekly_topic");
  const announcements = posts.filter(post => post.content_type === "announcement");
  const now = Date.now();
  const enrollments = ((rows || []) as unknown as Enrollment[]).filter(item =>
    new Date(item.starts_at).getTime() <= now && (!item.ends_at || new Date(item.ends_at).getTime() > now)
  );
  const name = profile.full_name?.trim() || "Estudante";
  return <main className="min-h-screen bg-[#f5f6f1] text-[#20382d]">
    <header className="border-b border-[#e1e7df] bg-white"><div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-5">
      <Link href="/" className="flex items-center gap-3"><img src="/logo-redacoes.svg" alt="Redações S.A." className="h-10 w-10 rounded-full object-contain ring-1 ring-white/20" /><span className="text-sm font-semibold text-[#174638]">Área do aluno</span></Link>
      <div className="flex items-center gap-4"><Link href="/student/redacoes" className="text-sm font-semibold text-[#477763]">Minhas redações</Link><span className="text-sm text-[#68756d]">{name}</span></div>
    </div></header>
    <div className="mx-auto max-w-7xl px-6 py-12">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#668173]">Sua jornada de aprendizagem</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#173f33]">Olá, {name}.</h1>
      <p className="mt-2 text-sm leading-6 text-[#68756d]">Acesse seus cursos, aulas, materiais e acompanhe suas redações.</p>
      <div className="mt-5 flex flex-wrap gap-3"><Link href="/student/mentoria" className="inline-flex rounded-xl border border-[#a78bfa]/40 bg-[#a78bfa]/10 px-4 py-2.5 text-sm font-semibold text-[#c4b5fd]">Minha mentoria</Link><Link href="/student/redacoes" className="inline-flex rounded-xl bg-[#174638] px-4 py-2.5 text-sm font-semibold text-white">Enviar ou acompanhar redações</Link><Link href="/student/monitoria" className="inline-flex rounded-xl border border-[#cbd8cd] bg-white px-4 py-2.5 text-sm font-semibold text-[#174638]">Agendar monitoria</Link><Link href="/planos" className="inline-flex rounded-xl border border-[#cbd8cd] bg-white px-4 py-2.5 text-sm font-semibold text-[#174638]">Ver planos e comprar créditos</Link></div>
      {dashboardError ? <p className="mt-8 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">Não foi possível carregar os avisos e o tema da semana.</p> : null}
      {weeklyTopic ? <section className="mt-8 overflow-hidden rounded-2xl border border-[#cbd8cd] bg-white">
        <div className="bg-[#174638] px-6 py-4 text-[#f3f1e9]"><p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#c8d9ce]">Proposta em destaque</p><h2 className="mt-1 text-xl font-semibold">Tema da semana</h2></div>
        <div className="p-6"><h3 className="text-xl font-semibold text-[#174638]">{weeklyTopic.title}</h3><p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-[#53645a]">{weeklyTopic.body}</p></div>
      </section> : null}
      {announcements.length > 0 ? <section className="mt-8"><div className="mb-4 flex items-center justify-between"><h2 className="text-xl font-semibold text-[#174638]">Quadro de avisos</h2><span className="text-xs text-[#7b887f]">{announcements.length} comunicado(s)</span></div><div className="grid gap-3 md:grid-cols-2">{announcements.map(post => <article key={post.id} className={post.pinned ? "rounded-2xl border border-[#b7cbbb] bg-[#eef4ee] p-5" : "rounded-2xl border border-[#e1e7df] bg-white p-5"}><div className="flex items-center gap-2"><span className="text-xs font-semibold uppercase tracking-[0.12em] text-[#668173]">Comunicado</span>{post.pinned ? <span className="rounded-full bg-white px-2 py-1 text-[10px] font-semibold text-[#477763]">Importante</span> : null}</div><h3 className="mt-2 font-semibold text-[#174638]">{post.title}</h3><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[#53645a]">{post.body}</p></article>)}</div></section> : null}
      {error ? <p className="mt-8 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">Não foi possível carregar suas matrículas: {error.message}</p> :
      enrollments.length === 0 ? <div className="mt-8 rounded-2xl border border-dashed border-[#cbd8cd] bg-white p-10 text-center"><h2 className="font-semibold text-[#174638]">Você ainda não possui cursos ativos</h2><p className="mt-2 text-sm text-[#68756d]">Quando o administrador liberar sua matrícula, o curso aparecerá aqui.</p></div> :
      <section className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-3">{enrollments.filter(item => item.courses).map(item => <article key={item.id} className="overflow-hidden rounded-2xl border border-[#e1e7df] bg-white">
        {item.courses!.cover_path ? <img src={supabase.storage.from("platform-visuals").getPublicUrl(item.courses!.cover_path).data.publicUrl} alt={`Capa de ${item.courses!.title}`} className="h-40 w-full object-cover" /> : <div className="h-40 bg-gradient-to-br from-[#174638] via-[#477763] to-[#a5b5a6]" />}
        <div className="p-6"><p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#668173]">Matrícula ativa</p><h2 className="mt-2 text-lg font-semibold text-[#174638]">{item.courses!.title}</h2>{item.courses!.description ? <p className="mt-2 line-clamp-3 text-sm leading-6 text-[#68756d]">{item.courses!.description}</p> : null}<p className="mt-4 text-xs text-[#7b887f]">Acesso desde {new Date(item.starts_at).toLocaleDateString("pt-BR", { timeZone: "America/Recife" })}</p><Link href={`/student/cursos/${item.course_id}`} className="mt-5 inline-flex rounded-xl bg-[#174638] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#205b49]">Acessar curso</Link></div>
      </article>)}</section>}
    </div>
  </main>;
}