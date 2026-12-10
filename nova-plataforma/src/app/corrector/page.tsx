import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function CorrectorDashboardPage() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile, error } = await supabase.from("profiles").select("full_name,role").eq("id",user.id).single();
  if(error || profile?.role!=="corrector") redirect("/");
  const { count: assignedCount } = await supabase.from("essay_assignments")
    .select("id",{count:"exact",head:true}).eq("corrector_id",user.id).in("status",["assigned","in_progress"]);
  const { count: completedCount } = await supabase.from("essay_corrections")
    .select("id",{count:"exact",head:true}).eq("corrector_id",user.id).eq("status","completed");
  const name=profile.full_name?.trim()||"Corretor";
  return <main className="min-h-screen bg-[#f5f6f1] text-[#20382d]">
    <header className="border-b border-[#e1e7df] bg-white"><div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-5">
      <Link href="/" className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#174638] text-sm font-semibold text-[#f3f1e9]">AM</span><span className="text-sm font-semibold text-[#174638]">Painel do corretor</span></Link><span className="text-sm text-[#68756d]">{name}</span>
    </div></header>
    <div className="mx-auto max-w-7xl px-6 py-12"><p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#668173]">Área de correção</p>
      <h1 className="mt-2 text-3xl font-semibold text-[#173f33]">Olá, {name}.</h1><p className="mt-2 text-sm text-[#68756d]">Acompanhe suas redações atribuídas e correções concluídas.</p>
      <section className="mt-8 grid gap-4 sm:grid-cols-2"><article className="rounded-2xl border border-[#e1e7df] bg-white p-6"><p className="text-sm text-[#68756d]">Redações em andamento</p><p className="mt-2 text-3xl font-semibold text-[#174638]">{assignedCount ?? 0}</p></article><article className="rounded-2xl border border-[#e1e7df] bg-white p-6"><p className="text-sm text-[#68756d]">Correções concluídas</p><p className="mt-2 text-3xl font-semibold text-[#174638]">{completedCount ?? 0}</p></article></section>
      <div className="mt-8 rounded-2xl border border-dashed border-[#cbd8cd] bg-white p-8"><h2 className="font-semibold text-[#174638]">Fila de correções</h2><p className="mt-2 text-sm text-[#68756d]">A interface para abrir redações, registrar critérios e devolver correções será implementada na próxima etapa.</p></div>
    </div>
  </main>;
}
