import Link from "next/link";
import { redirect } from "next/navigation";
import MarketingNav from "@/components/marketing-nav";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";
import { getOwnCompensation } from "@/lib/own-compensation";
import { updateAccount } from "./actions";

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ salvo?: string; erro?: string }> }) {
  const supabase = await createSupabaseServerClient();
  const [user, params] = await Promise.all([getRequestUser(), searchParams]);
  if (!user) redirect("/login");
  const ownCompensation = await getOwnCompensation();
  const metadata = user.user_metadata || {};
  const fullName = typeof metadata.full_name === "string" ? metadata.full_name : "";
  const phone = typeof metadata.phone === "string" ? metadata.phone : "";
  return (
    <main className="min-h-screen bg-[#EFF8FA] text-[#173B4A]">
      <MarketingNav active="geral" />
      <section className="mx-auto max-w-2xl px-5 py-12">
        <Link href="/" className="text-sm font-semibold text-[#087F9B] hover:underline">← Voltar ao início</Link>
        {ownCompensation&&<Link href="/conta/remuneracao" className="mt-5 flex items-center justify-between rounded-2xl border border-[#D4E8ED] bg-white p-4 font-semibold text-[#087F9B]">Minha remuneração <span aria-hidden="true">→</span></Link>}
        <div className="mt-5 rounded-3xl border border-[#D4E8ED] bg-white p-6 shadow-sm sm:p-8">
          <div data-rsa-page-title="cluster"><p className="text-xs font-bold uppercase tracking-wider text-[#087F9B]">Minha conta</p>
          <h1 className="mt-2 text-2xl font-bold">Editar meus dados</h1>
          <p className="mt-2 text-sm text-slate-600">Atualize suas informações de acesso e contato.</p></div>
          {params.salvo === "1" ? <p role="status" className="mt-5 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">Dados atualizados. Se você alterou o e-mail, confirme a alteração pelo link enviado ao novo endereço.</p> : null}
          {params.erro ? <p role="alert" className="mt-5 rounded-xl bg-red-50 p-3 text-sm text-red-700">{params.erro === "campos" ? "Preencha nome e e-mail." : "Não foi possível salvar. Confira os dados e tente novamente."}</p> : null}
          <form action={updateAccount} className="mt-6 space-y-5">
            <label className="block text-sm font-semibold">Nome completo
              <input name="full_name" required defaultValue={fullName} autoComplete="name" className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 font-normal outline-none focus:border-[#087F9B] focus:ring-2 focus:ring-[#087F9B]/15" />
            </label>
            <label className="block text-sm font-semibold">E-mail
              <input name="email" type="email" required defaultValue={user.email || ""} autoComplete="email" className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 font-normal outline-none focus:border-[#087F9B] focus:ring-2 focus:ring-[#087F9B]/15" />
              <span className="mt-1 block text-xs font-normal text-slate-500">A troca do e-mail pode exigir confirmação no endereço novo.</span>
            </label>
            <label className="block text-sm font-semibold">Telefone
              <input name="phone" type="tel" defaultValue={phone} autoComplete="tel" placeholder="(00) 00000-0000" className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 font-normal outline-none focus:border-[#087F9B] focus:ring-2 focus:ring-[#087F9B]/15" />
            </label>
            <button type="submit" className="w-full rounded-xl bg-[#087F9B] px-5 py-3 font-bold text-white transition hover:bg-[#066b83]">Salvar alterações</button>
          </form>
        </div>
      </section>
    </main>
  );
}
