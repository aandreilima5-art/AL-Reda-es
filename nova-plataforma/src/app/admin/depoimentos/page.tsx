import { getRequestRoleProfile } from "@/lib/workspace-context";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";
import { createTestimonial, deleteTestimonial, toggleTestimonial } from "./actions";

export default async function AdminTestimonialsPage({ searchParams }: { searchParams: Promise<{ saved?: string; deleted?: string }> }) {
  const supabase = await createSupabaseServerClient();
  const user=await getRequestUser();
  if (!user) redirect("/login");
  const profile=await getRequestRoleProfile(user.id);
  if (profile?.role !== "admin") redirect("/");
  const { data: testimonials, error } = await supabase.from("student_testimonials").select("*").order("sort_order").order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  const params = await searchParams;
  return <main className="min-h-screen bg-[#f5f6f1] text-[#20382d]">
    <header className="border-b border-[#e1e7df] bg-white"><div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5"><Link href="/admin" className="text-sm font-semibold text-[#174638]">← Painel administrativo</Link><span className="text-sm text-[#68756d]">Redações S.A.</span></div></header>
    <div className="mx-auto max-w-6xl px-6 py-10">
      <div data-rsa-page-title="cluster"><p className="text-xs font-semibold uppercase tracking-[.2em] text-[#668173]">Prova social</p><h1 className="mt-2 text-3xl font-semibold text-[#173f33]">Depoimentos de alunos</h1>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-[#68756d]">Cadastre fotos, feedbacks e notas/conquistas. Escolha onde cada depoimento aparecerá e publique quando estiver pronto.</p></div>
      {params.saved ? <p className="mt-5 rounded-xl bg-[#e7f1e9] p-3 text-sm text-[#276044]">Depoimento cadastrado.</p> : null}
      {params.deleted ? <p className="mt-5 rounded-xl bg-[#e7f1e9] p-3 text-sm text-[#276044]">Depoimento removido.</p> : null}
      <section className="mt-8 rounded-2xl border border-[#e1e7df] bg-white p-6 sm:p-8">
        <h2 className="text-lg font-semibold text-[#174638]">Adicionar depoimento</h2>
        <form action={createTestimonial} className="mt-5 grid gap-5 md:grid-cols-2">
          <div><label className="mb-2 block text-sm font-medium" htmlFor="student_name">Nome do aluno</label><input id="student_name" name="student_name" required maxLength={100} placeholder="Ex.: Maria S." className="w-full rounded-xl border border-[#dce4dc] px-4 py-3 text-sm"/></div>
          <div><label className="mb-2 block text-sm font-medium" htmlFor="course_name">Curso / turma</label><input id="course_name" name="course_name" maxLength={120} placeholder="Ex.: Polícia Militar de Pernambuco" className="w-full rounded-xl border border-[#dce4dc] px-4 py-3 text-sm"/></div>
          <div className="md:col-span-2"><label className="mb-2 block text-sm font-medium" htmlFor="feedback">Feedback do aluno</label><textarea id="feedback" name="feedback" required maxLength={1200} rows={4} placeholder="O que o aluno comentou sobre a experiência..." className="w-full rounded-xl border border-[#dce4dc] px-4 py-3 text-sm"/></div>
          <div><label className="mb-2 block text-sm font-medium" htmlFor="score_label">Nota ou conquista (opcional)</label><input id="score_label" name="score_label" maxLength={80} placeholder="Ex.: Nota 960 • Redação" className="w-full rounded-xl border border-[#dce4dc] px-4 py-3 text-sm"/></div>
          <div><label className="mb-2 block text-sm font-medium" htmlFor="photo">Foto do aluno (JPG, PNG ou WEBP; até 5 MB)</label><input id="photo" name="photo" type="file" accept="image/jpeg,image/png,image/webp" required className="w-full rounded-xl border border-[#dce4dc] p-2.5 text-sm"/></div>
          <div className="flex flex-wrap gap-5 md:col-span-2 text-sm"><label className="flex items-center gap-2"><input type="checkbox" name="show_home" defaultChecked/> Mostrar na página inicial</label><label className="flex items-center gap-2"><input type="checkbox" name="show_login" defaultChecked/> Mostrar na página de login</label><label className="flex items-center gap-2"><input type="checkbox" name="is_published"/> Publicar imediatamente</label></div>
          <div className="md:col-span-2"><button className="rounded-xl bg-[#174638] px-6 py-3 font-semibold text-white hover:bg-[#205b49]">Salvar depoimento</button></div>
        </form>
      </section>
      <section className="mt-10"><h2 className="text-xl font-semibold text-[#173f33]">Depoimentos cadastrados</h2>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {(testimonials || []).map((item: any) => {
            const photoUrl = item.photo_path ? supabase.storage.from("student-testimonials").getPublicUrl(item.photo_path).data.publicUrl : null;
            return <article key={item.id} className="rounded-2xl border border-[#e1e7df] bg-white p-5">
              <div className="flex gap-4">{photoUrl ? <img src={photoUrl} alt={item.student_name} className="h-16 w-16 rounded-xl object-cover"/> : null}<div><h3 className="font-semibold text-[#174638]">{item.student_name}</h3><p className="text-xs text-[#68756d]">{item.course_name || "Aluno"}</p>{item.score_label ? <p className="mt-1 text-sm font-bold text-[#8b62bd]">{item.score_label}</p> : null}</div></div>
              <p className="mt-4 text-sm leading-6 text-[#53645a]">“{item.feedback}”</p>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#edf0eb] pt-4 text-xs text-[#68756d]"><span>{item.show_home ? "Início" : ""}{item.show_home && item.show_login ? " • " : ""}{item.show_login ? "Login" : ""}</span><span className={item.is_published ? "font-semibold text-emerald-700" : "font-semibold text-amber-700"}>{item.is_published ? "Publicado" : "Rascunho"}</span></div>
              <div className="mt-4 flex gap-2"><form action={toggleTestimonial}><input type="hidden" name="id" value={item.id}/><input type="hidden" name="published" value={String(item.is_published)}/><button className="rounded-lg border border-[#dce4dc] px-3 py-2 text-xs font-semibold">{item.is_published ? "Despublicar" : "Publicar"}</button></form><form action={deleteTestimonial}><input type="hidden" name="id" value={item.id}/><button className="rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-700">Excluir</button></form></div>
            </article>;
          })}
          {!testimonials?.length ? <p className="rounded-xl border border-dashed border-[#cbd8cd] p-6 text-sm text-[#68756d]">Nenhum depoimento cadastrado ainda.</p> : null}
        </div>
      </section>
    </div>
  </main>;
}
