import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import DeleteAccountButton from "./DeleteAccountButton";
import PromoteAdminForm from "./PromoteAdminForm";

export default async function AdminAccountsPage() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (me?.role !== "admin") redirect("/");

  const { data: accounts, error } = await supabase
    .from("profiles")
    .select("id,full_name,created_at")
    .eq("role", "account")
    .order("created_at", { ascending: false })
    .limit(500);

  return <main className="min-h-screen bg-[#f5f6f1] text-[#20382d]">
    <header className="border-b border-[#e1e7df] bg-white"><div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-5">
      <Link href="/admin" className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#174638] text-sm font-semibold text-[#f3f1e9]">AM</span><span className="text-sm font-semibold text-[#174638]">Painel administrativo</span></Link>
      <Link href="/admin" className="text-sm font-medium text-[#547365]">Voltar ao painel</Link>
    </div></header>
    <div className="mx-auto max-w-7xl px-6 py-10">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#668173]">Gestão de usuários</p>
      <h1 className="mt-2 text-3xl font-semibold text-[#173f33]">Contas criadas</h1>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-[#68756d]">Pessoas que já criaram acesso à Redações S.A., mas ainda não tiveram uma compra confirmada. Elas não são contabilizadas como alunos.</p>
      <PromoteAdminForm />
      <section className="mt-8 rounded-2xl border border-[#e1e7df] bg-white p-5">
        <p className="text-xs text-[#758278]">Contas aguardando primeira compra</p>
        <p className="mt-2 text-2xl font-semibold text-[#174638]">{accounts?.length || 0}</p>
      </section>
      <section className="mt-8">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold text-[#174638]">Cadastros recentes</h2><span className="text-xs text-[#849087]">Até 500 contas</span></div>
        {error ? <p className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">Não foi possível carregar as contas: {error.message}</p>
          : !accounts?.length ? <div className="rounded-2xl border border-dashed border-[#cbd8cd] bg-white p-8 text-center text-sm text-[#68756d]">Nenhuma conta aguardando compra.</div>
          : <div className="space-y-3">{accounts.map(account => <article key={account.id} className="rounded-2xl border border-[#e1e7df] bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-semibold text-[#174638]">{account.full_name?.trim() || "Conta sem nome"}</h3><p className="mt-1 text-xs text-[#849087]">ID: {account.id}</p><p className="mt-1 text-xs text-[#849087]">Cadastro em {new Date(account.created_at).toLocaleDateString("pt-BR", { timeZone: "America/Recife" })}</p></div><div className="flex flex-wrap items-center gap-3"><span className="rounded-full bg-[#f2f3ef] px-3 py-1.5 text-xs font-semibold text-[#68756d]">Conta criada · sem compra confirmada</span><DeleteAccountButton userId={account.id} userName={account.full_name?.trim() || "esta pessoa"} /></div></div>
          </article>)}</div>}
      </section>
      <p className="mt-8 text-xs text-[#849087]">Quando uma compra for confirmada, a conta será promovida automaticamente para a seção Alunos.</p>
    </div>
  </main>;
}
