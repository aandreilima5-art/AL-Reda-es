import { getRequestRoleProfile } from "@/lib/workspace-context";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";
import { createDiscountCoupon, updateDiscountCoupon } from "./actions";

type Coupon = {
  id: string; code: string; discount_percent: number;
  max_redemptions: number | null; is_active: boolean; created_at: string;
};

export default async function AdminCouponsPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const supabase = await createSupabaseServerClient();
  const user=await getRequestUser();
  if (!user) redirect("/login");
  const profile=await getRequestRoleProfile(user.id);
  if (profile?.role !== "admin") redirect("/");
  const [{ data, error }, params] = await Promise.all([
    supabase.from("discount_coupons").select("id,code,discount_percent,max_redemptions,is_active,created_at").order("created_at", { ascending: false }),
    searchParams
  ]);
  const coupons = (data || []) as Coupon[];
  return <main className="min-h-screen bg-[#071827] px-5 py-9 text-slate-100 sm:px-8">
    <div className="mx-auto max-w-5xl">
      <header className="flex items-center justify-between"><Link href="/admin" className="text-sm font-semibold text-[#69f0c4]">← Painel administrativo</Link><span className="rounded-full border border-[#20d6a0]/20 bg-[#20d6a0]/10 px-3 py-1.5 text-xs font-semibold text-[#8af5d2]">Gestão comercial</span></header>
      <section data-rsa-page-title="group" className="mt-7 rounded-3xl border border-white/10 bg-gradient-to-br from-[#12344c] to-[#282343] p-7">
        <p className="text-[10px] font-bold uppercase tracking-[.22em] text-[#69f0c4]">Benefícios e bolsas</p>
        <h1 className="mt-2 text-3xl font-black text-white">Cupons de desconto</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-300">Crie códigos promocionais ou bolsas integrais. O desconto é aplicado sobre o preço do plano e os créditos são liberados automaticamente quando a bolsa cobre 100% do valor.</p>
      </section>
      {params.saved === "1" ? <p role="status" className="mt-5 rounded-xl border border-emerald-400/20 bg-emerald-400/10 p-4 text-sm text-emerald-200">Cupom salvo com sucesso.</p> : null}
      {error ? <p className="mt-5 rounded-xl border border-red-400/20 bg-red-950/40 p-4 text-sm text-red-200">{error.message}</p> : null}
      <section className="mt-7 rounded-2xl border border-white/10 bg-[#10283d] p-6">
        <h2 className="text-lg font-bold text-white">Criar cupom</h2>
        <form action={createDiscountCoupon} className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className="text-xs font-semibold text-slate-300">Código do cupom<input name="code" required minLength={3} maxLength={40} placeholder="Ex.: BOLSA100" className="mt-2 w-full rounded-xl border border-white/10 bg-[#081f33] px-3 py-3 text-sm uppercase text-white placeholder:text-slate-500"/></label>
          <label className="text-xs font-semibold text-slate-300">Desconto (%)<input name="discount_percent" type="number" required min="1" max="100" step="1" placeholder="100" className="mt-2 w-full rounded-xl border border-white/10 bg-[#081f33] px-3 py-3 text-sm text-white"/></label>
          <label className="text-xs font-semibold text-slate-300">Limite de utilizações <span className="font-normal text-slate-500">(vazio = ilimitado)</span><input name="max_redemptions" type="number" min="1" max="100000" step="1" placeholder="Ilimitado" className="mt-2 w-full rounded-xl border border-white/10 bg-[#081f33] px-3 py-3 text-sm text-white"/></label>
          <label className="flex items-center gap-2 self-end pb-3 text-sm text-slate-300"><input type="checkbox" name="is_active" defaultChecked className="h-4 w-4 accent-[#20d6a0]"/> Cupom ativo</label>
          <div className="sm:col-span-2"><button className="rounded-xl bg-[#20d6a0] px-5 py-3 text-sm font-extrabold text-[#06283a]">Criar cupom</button></div>
        </form>
      </section>
      <section className="mt-9">
        <h2 className="text-xl font-bold text-white">Cupons cadastrados ({coupons.length})</h2>
        <div className="mt-4 space-y-3">{coupons.map(coupon => <article key={coupon.id} className="rounded-2xl border border-white/10 bg-[#10283d] p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><p className="font-mono text-lg font-black tracking-wider text-[#8af5d2]">{coupon.code}</p><p className="mt-1 text-xs text-slate-400">{coupon.discount_percent}% de desconto · {coupon.max_redemptions ? "Até "+coupon.max_redemptions+" utilizações" : "Utilizações ilimitadas"}</p></div><span className={coupon.is_active ? "rounded-full bg-emerald-400/10 px-3 py-1 text-xs font-bold text-emerald-300" : "rounded-full bg-slate-400/10 px-3 py-1 text-xs font-bold text-slate-400"}>{coupon.is_active ? "Ativo" : "Inativo"}</span></div>
          <form action={updateDiscountCoupon} className="grid gap-3 sm:grid-cols-4"><input type="hidden" name="id" value={coupon.id}/><label className="text-xs text-slate-400">Código<input name="code" required defaultValue={coupon.code} className="mt-1 w-full rounded-lg border border-white/10 bg-[#081f33] px-3 py-2 text-sm font-mono text-white"/></label><label className="text-xs text-slate-400">Desconto (%)<input name="discount_percent" type="number" min="1" max="100" required defaultValue={coupon.discount_percent} className="mt-1 w-full rounded-lg border border-white/10 bg-[#081f33] px-3 py-2 text-sm text-white"/></label><label className="text-xs text-slate-400">Limite<input name="max_redemptions" type="number" min="1" max="100000" defaultValue={coupon.max_redemptions ?? ""} placeholder="Ilimitado" className="mt-1 w-full rounded-lg border border-white/10 bg-[#081f33] px-3 py-2 text-sm text-white"/></label><div className="flex items-end gap-3"><label className="flex items-center gap-2 pb-2 text-xs text-slate-300"><input type="checkbox" name="is_active" defaultChecked={coupon.is_active} className="accent-[#20d6a0]"/> Ativo</label><button className="rounded-lg bg-[#20d6a0] px-4 py-2 text-xs font-extrabold text-[#06283a]">Salvar</button></div></form>
        </article>)}</div>
        {!coupons.length && !error ? <p className="mt-4 rounded-xl border border-dashed border-white/15 p-7 text-center text-sm text-slate-400">Nenhum cupom cadastrado.</p> : null}
      </section>
    </div>
  </main>;
}
