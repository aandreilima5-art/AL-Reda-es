import { getRequestRoleProfile } from "@/lib/workspace-context";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";
import { saveAxis,archiveAxis } from "./actions";

import ThemePdfForm from "./theme-pdf-form";
import ThemeRow from "./theme-row";

export default async function AdminThemesPage() {
  const supabase=await createSupabaseServerClient();
  const user=await getRequestUser();
  if(!user) redirect("/login");
  const profile=await getRequestRoleProfile(user.id);
  if(profile?.role!=="admin") redirect("/");
  const now=new Date().toISOString();
  const [{data:axes},{data:themes,error:themesError},{data:courses},{data:weeklyPosts,error:weeklyError}]=await Promise.all([
    supabase.from("essay_axes").select("id,name,description,is_active").order("name"),
    supabase.from("essay_prompts").select("id,title,statement,instructions,status,course_id,axis_id,created_at,support_pdf_name,answer_sheet_pdf_name").order("created_at",{ascending:false}).limit(300),
    supabase.from("courses").select("id,title").order("title"),
    supabase.from("dashboard_content").select("id,essay_prompt_id,course_id,title,body,pinned,starts_at").eq("content_type","weekly_topic").eq("published",true).lte("starts_at",now).or(`ends_at.is.null,ends_at.gt.${now}`).order("pinned",{ascending:false}).order("starts_at",{ascending:false}).order("id")
  ]);
  const axisMap=new Map((axes||[]).map(a=>[a.id,a.name]));
  const courseMap=new Map((courses||[]).map(c=>[c.id,c.title]));
  return <main className="min-h-screen bg-[#071827] text-slate-100"><header className="border-b border-white/10 bg-[#0b2033]"><div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-5"><Link href="/admin" className="text-sm font-semibold text-[#8af5d2]">← Painel administrativo</Link><Link href="/admin/inteligencia-pedagogica" className="rounded-xl bg-violet-400/15 px-4 py-2 text-sm font-semibold text-violet-200">Inteligência Pedagógica →</Link></div></header>
  <div className="mx-auto max-w-7xl px-6 py-9"><div data-rsa-page-title="cluster"><p className="text-xs font-bold uppercase tracking-[.2em] text-[#69f0c4]">Conteúdo acadêmico</p><h1 className="mt-2 text-3xl font-black">Banco de Temas e Eixos</h1><p className="mt-2 max-w-3xl text-sm leading-6 text-slate-400">Cadastre temas, associe eixos e mantenha um acervo reutilizável. Arquivar não apaga o vínculo histórico das redações já enviadas.</p></div>
  <div className="mt-8 grid gap-6 lg:grid-cols-[.8fr_1.2fr]">
    <section className="rounded-2xl border border-white/10 bg-[#10283d] p-5"><h2 className="text-lg font-bold">Criar eixo temático</h2><form action={saveAxis} className="mt-4 space-y-3"><input name="name" required minLength={2} maxLength={100} placeholder="Ex.: Saúde" className="w-full rounded-xl border border-white/10 bg-[#071827] px-4 py-3 text-sm"/><textarea name="description" rows={3} placeholder="Descrição do eixo (opcional)" className="w-full rounded-xl border border-white/10 bg-[#071827] px-4 py-3 text-sm"/><button className="rounded-xl bg-violet-400 px-4 py-3 text-sm font-bold text-[#17112b]">Salvar eixo</button></form>
    <div className="mt-6 space-y-2">{(axes||[]).map(axis=><div key={axis.id} className="flex items-center justify-between gap-3 rounded-xl bg-white/5 p-3"><div><p className="text-sm font-semibold">{axis.name}</p>{axis.description?<p className="mt-1 text-xs text-slate-400">{axis.description}</p>:null}</div>{axis.is_active?<form action={archiveAxis}><input type="hidden" name="id" value={axis.id}/><button className="text-xs font-semibold text-amber-300">Arquivar</button></form>:<span className="text-xs text-slate-500">Arquivado</span>}</div>)}</div></section>
    <section className="rounded-2xl border border-white/10 bg-[#10283d] p-5"><h2 className="text-lg font-bold">Cadastrar tema de redação</h2><ThemePdfForm><input name="title" required minLength={3} maxLength={180} placeholder="Título do tema" className="w-full rounded-xl border border-white/10 bg-[#071827] px-4 py-3 text-sm"/><textarea name="statement" maxLength={12000} rows={5} placeholder="Proposta de redação / comando (opcional se anexar os textos de apoio em PDF)" className="w-full rounded-xl border border-white/10 bg-[#071827] px-4 py-3 text-sm"/><textarea name="instructions" rows={2} placeholder="Orientações adicionais (opcional)" className="w-full rounded-xl border border-white/10 bg-[#071827] px-4 py-3 text-sm"/><div className="grid gap-3 sm:grid-cols-2"><select name="axis_id" defaultValue="" className="rounded-xl border border-white/10 bg-[#071827] px-4 py-3 text-sm"><option value="">Sem eixo associado</option>{(axes||[]).filter(a=>a.is_active).map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select><select name="course_id" defaultValue="" className="rounded-xl border border-white/10 bg-[#071827] px-4 py-3 text-sm"><option value="">Tema geral (todos os cursos)</option>{(courses||[]).map(c=><option key={c.id} value={c.id}>{c.title}</option>)}</select></div></ThemePdfForm></section>
  </div>
  <section className="mt-8 rounded-2xl border border-white/10 bg-[#10283d] p-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-bold">Acervo de temas</h2><span className="text-xs text-slate-400">{(themes||[]).length} temas recentes</span></div>
    {themesError&&<p role="alert" className="mt-3 text-sm text-rose-300">Não foi possível carregar os temas: {themesError.message}</p>}
    {weeklyError&&<p role="alert" className="mt-3 text-xs text-amber-300">Não foi possível verificar o tema semanal atual. A promoção continuará disponível.</p>}
    <div className="mt-4 space-y-2">
      {(themes||[]).map(theme=>{
        const latest=(weeklyPosts||[]).find(post=>!theme.course_id||!post.course_id||post.course_id===theme.course_id);
        const isCurrent=!!(latest&&latest.pinned&&latest.essay_prompt_id===theme.id&&latest.title===theme.title&&latest.body===theme.statement&&latest.course_id===theme.course_id);
        return <ThemeRow key={theme.id} theme={theme} axisName={axisMap.get(theme.axis_id)||"Sem eixo"} courseName={theme.course_id?(courseMap.get(theme.course_id)||"Curso específico"):"Todos os cursos"} isCurrent={isCurrent}/>;
      })}
      {!themesError&&!themes?.length&&<p className="text-sm text-slate-400">Nenhum tema cadastrado.</p>}
    </div>
  </section>
  </div></main>;
}
