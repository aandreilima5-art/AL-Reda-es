import { getRequestRoleProfile } from "@/lib/workspace-context";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";
import PromoteAdminForm from "../contas/PromoteAdminForm";

export default async function AdminAdministratorsPage() {
  const supabase = await createSupabaseServerClient();
  const user=await getRequestUser();
  if (!user) redirect("/login");
  const me=await getRequestRoleProfile(user.id);
  if (me?.role !== "admin") redirect("/");

  const [{ data: candidates }, { data: admins }] = await Promise.all([
    supabase.from("profiles").select("id,full_name,role,created_at").neq("role", "admin").order("full_name", { ascending: true }).limit(1000),
    supabase.from("profiles")
    .select("id,full_name,created_at").eq("role", "admin")
    .order("created_at", { ascending: true }).limit(250)
  ]);

  return <main className="min-h-screen bg-[#f5f6f1] text-[#20382d]">
    <header className="border-b border-[#e1e7df] bg-white"><div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-5">
      <Link href="/admin" className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#174638] text-sm font-semibold text-[#f3f1e9]">AM</span><span className="text-sm font-semibold text-[#174638]">Painel administrativo</span></Link>
      <Link href="/admin" className="text-sm font-medium text-[#547365]">Voltar ao painel</Link>
    </div></header>
    <div className="mx-auto max-w-7xl px-6 py-10">
      <div data-rsa-page-title="cluster"><p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#668173]">Segurança e permissões</p>
      <h1 className="mt-2 text-3xl font-semibold text-[#173f33]">Administradores</h1>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-[#68756d]">Gerencie quem possui acesso administrativo à Redações S.A. A busca considera todas as contas cadastradas, incluindo alunos, contas sem compra e outros perfis.</p></div>
      <PromoteAdminForm accounts={candidates || []} />
      <section className="mt-8">
        <h2 className="mb-4 text-lg font-semibold text-[#174638]">Administradores atuais</h2>
        {!admins?.length ? <div className="rounded-2xl border border-dashed border-[#cbd8cd] bg-white p-8 text-center text-sm text-[#68756d]">Nenhum administrador encontrado.</div> :
          <div className="space-y-3">{admins.map(admin => <article key={admin.id} className="rounded-2xl border border-[#e1e7df] bg-white p-5">
            <h3 className="font-semibold text-[#174638]">{admin.full_name?.trim() || "Administrador sem nome"}</h3>
            <p className="mt-1 text-xs text-[#849087]">ID: {admin.id}</p>
            <p className="mt-1 text-xs text-[#849087]">Cadastro em {new Date(admin.created_at).toLocaleDateString("pt-BR", { timeZone: "America/Recife" })}</p>
          </article>)}</div>}
      </section>
    </div>
  </main>;
}
