import Link from "next/link";
import MarketingNav from "@/components/marketing-nav";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const money = (value: number) => Number(value).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const intervals: Record<string, string> = { week: "semana", month: "mês", year: "ano" };

export default async function PublicPlansPage({ searchParams }: { searchParams: Promise<{ submitted?: string }> }) {
  const supabase = await createSupabaseServerClient();
  const [{ data }, params] = await Promise.all([
    supabase.from("billing_products").select("id,product_type,title,description,price,essay_credits,mentorship_credits,interval_unit,interval_count")
      .eq("is_active", true).in("product_type", ["essay_subscription", "essay_credit_pack", "mentorship_credit_pack"]).order("price", { ascending: true }),
    searchParams
  ]);
  return <main className="min-h-screen bg-[#f5f6f1] text-[#20382d]"><MarketingNav active="redacao" /><div className="mx-auto max-w-6xl px-6 py-14">
    <Link href="/" className="text-sm font-semibold text-[#477763]">← Voltar ao início</Link>
    <p className="mt-10 text-xs font-semibold uppercase tracking-[0.2em] text-[#668173]">Redações S.A.</p>
    <h1 className="mt-2 text-4xl font-semibold tracking-tight text-[#173f33]">Escolha seu plano</h1>
    <p className="mt-3 max-w-2xl text-sm leading-6 text-[#68756d]">Escolha sua oferta, faça o PIX e envie o comprovante. A liberação ocorre após a conferência do pagamento.</p>
    {params.submitted ? <p role="status" className="mt-6 rounded-xl bg-green-50 p-4 text-sm text-green-800">Comprovante enviado! Seu pedido está aguardando análise.</p> : null}
    <div className="mt-9 grid gap-5 md:grid-cols-2 lg:grid-cols-3">{(data || []).map(product => <article key={product.id} className="rounded-2xl border border-[#e1e7df] bg-white p-6 shadow-sm">
      <p className="text-xs font-semibold uppercase tracking-wide text-[#668173]">{product.product_type === "mentorship_credit_pack" ? "Mentoria individual" : product.product_type === "essay_subscription" ? "Renovação manual" : "Pacote avulso"}</p>
      <h2 className="mt-2 text-xl font-semibold text-[#174638]">{product.title}</h2>
      <p className="mt-2 min-h-12 text-sm leading-6 text-[#68756d]">{product.description || (product.product_type === "mentorship_credit_pack" ? "Créditos exclusivos para agendar sessões individuais de mentoria." : "Créditos para enviar redações para correção.")}</p>
      <p className="mt-5 text-3xl font-semibold text-[#174638]">{money(Number(product.price))}</p>
      <p className="mt-2 text-sm text-[#53645a]">{product.product_type === "mentorship_credit_pack" ? product.mentorship_credits+" créditos de mentoria" : product.essay_credits+" créditos de correção"}{product.product_type === "essay_subscription" ? " por "+(product.interval_count > 1 ? product.interval_count+" " : "")+intervals[product.interval_unit || "month"] : " sem recorrência"}</p>
      <Link href={"/planos/comprar/"+product.id} className="mt-6 inline-flex w-full justify-center rounded-xl bg-[#174638] px-4 py-3 text-sm font-semibold text-white">Comprar por PIX</Link>
    </article>)}</div>
    {!data?.length ? <p className="mt-8 rounded-2xl border border-dashed border-[#cbd8cd] bg-white p-8 text-center text-sm text-[#68756d]">Os planos estarão disponíveis em breve.</p> : null}
    <p className="mt-8 text-xs text-[#78857b]">Os planos com periodicidade não têm cobrança automática: cada renovação deverá ser paga manualmente por PIX e aprovada pela equipe.</p>
  </div></main>;
}
