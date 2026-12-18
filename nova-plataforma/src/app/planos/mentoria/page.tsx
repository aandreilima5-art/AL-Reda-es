import Link from "next/link";
import MarketingNav from "@/components/marketing-nav";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type Product = { id: string; title: string; description: string | null; price: number | string; original_price: number | string | null; is_on_sale: boolean; essay_credits: number; monitoring_credits: number; mentorship_credits: number; accompaniment_credits: number; product_type: string; interval_unit: string | null; interval_count: number };
const money = (value: number) => Number(value).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const intervals: Record<string, string> = { week: "semana", month: "mês", year: "ano" };

export default async function MentorshipPlansPage() {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("billing_products")
    .select("id,title,description,price,original_price,is_on_sale,essay_credits,monitoring_credits,mentorship_credits,accompaniment_credits,product_type,interval_unit,interval_count")
    .eq("is_active", true).in("display_location", ["mentoria", "both"]).order("price", { ascending: true });
  const products = ((data || []) as Product[]).filter(product => product.mentorship_credits > 0);

  return <main className="min-h-screen bg-[#F7F4FB] text-[#302744]">
    <MarketingNav active="redacao" />
    <div className="mx-auto max-w-6xl px-5 py-8 sm:px-6 sm:py-10">
      <Link href="/planos" className="text-sm font-semibold text-[#8065A9] hover:underline">← Voltar aos cursos</Link>
      <p className="mt-6 text-xs font-semibold uppercase tracking-[0.2em] text-[#8A70B8]">Planos e serviços</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Planos de mentoria</h1>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-[#756B83]">Escolha o pacote de encontros individuais que melhor atende às suas necessidades.</p>

      {products.length ? <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {products.map(product => <article key={product.id} className={`relative flex flex-col rounded-2xl border p-5 shadow-sm ${product.is_on_sale ? "border-[#D7B5ED] bg-gradient-to-br from-[#FFF9FF] to-[#F0E6F8] shadow-[0_8px_28px_rgba(138,112,184,0.16)]" : "border-[#E3D9EF] bg-white"}`}>
          <div className="flex items-start justify-between gap-2"><h2 className="text-lg font-semibold">{product.title}</h2>{product.is_on_sale ? <span className="shrink-0 rounded-full bg-gradient-to-r from-[#8A55B5] to-[#B56BCB] px-2.5 py-1 text-[10px] font-extrabold tracking-wide text-white">OFERTA ESPECIAL</span> : null}</div>
          {product.description ? <p className="mt-2 text-sm leading-5 text-[#756B83]">{product.description}</p> : null}
          <div className="mt-4">{product.is_on_sale ? <p className="text-xs font-medium text-[#8A70B8] line-through">{money(Number(product.original_price ?? product.price))}</p> : null}<p className={`text-2xl font-extrabold ${product.is_on_sale ? "text-[#8245A7]" : ""}`}>{money(Number(product.price))}{product.is_on_sale ? <span className="ml-1 text-xs font-semibold text-[#8A70B8]">/ oferta</span> : null}</p></div>
          <div className="mt-3 flex-1 space-y-2 text-sm text-[#756B83]">
            <p><strong className="text-[#8A70B8]">{product.mentorship_credits}</strong> {product.mentorship_credits === 1 ? "crédito de mentoria" : "créditos de mentoria"}</p>
            {product.product_type === "essay_credit_pack" ? <p>Pacote sem renovação automática.</p> : <p>Periodicidade: {product.interval_count > 1 ? product.interval_count + " " : ""}{intervals[product.interval_unit || "month"]}</p>}
          </div>
          <Link href={"/planos/comprar/" + product.id} className="mt-5 inline-flex w-full justify-center rounded-xl bg-[#8A70B8] px-4 py-3 text-sm font-semibold text-white hover:opacity-90">Ver opções de pagamento</Link>
        </article>)}
      </div> : <div className="mt-6 rounded-xl border border-dashed border-[#DED3E9] bg-white p-8 text-center">
        <p className="font-semibold">Planos de mentoria em breve</p>
        <p className="mt-1 text-sm text-[#756B83]">As opções aparecerão aqui assim que forem publicadas no painel administrativo.</p>
      </div>}
    </div>
  </main>;
}
