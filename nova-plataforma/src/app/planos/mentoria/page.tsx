import Link from "next/link";
import MarketingNav from "@/components/marketing-nav";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type Product = { id: string; title: string; description: string | null; price: number | string; original_price: number | string | null; is_on_sale: boolean; mentorship_credits: number };
type PaymentOption = { id: string; product_id: string; code: string; title: string; price: number | string; original_price: number | string; is_on_sale: boolean; sale_price: number | string | null; monthly_mentorship_credits: number; installment_count: number | null };
const money = (value: number) => Number(value).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const optionDescriptions: Record<string, string> = {
  monthly_recurring: "Cobrança mensal, sem fidelidade.",
  annual_recurring: "Cobrança mensal recorrente, com compromisso de 12 meses.",
  annual_installment: "Compra anual fechada, parcelada no cartão.",
  annual_upfront: "Compra anual fechada, paga à vista."
};

export default async function MentorshipPlansPage() {
  const supabase = await createSupabaseServerClient();
  const [{ data: productsData }, { data: optionsData }] = await Promise.all([
    supabase.from("billing_products")
      .select("id,title,description,price,original_price,is_on_sale,mentorship_credits")
      .eq("is_active", true).in("display_location", ["mentoria", "both"])
      .gt("mentorship_credits", 0).order("price", { ascending: true }),
    supabase.from("billing_product_payment_options")
      .select("id,product_id,code,title,price,original_price,is_on_sale,sale_price,monthly_mentorship_credits,installment_count")
      .eq("is_active", true).order("display_order").order("created_at")
  ]);
  const products = (productsData || []) as Product[];
  const options = (optionsData || []) as PaymentOption[];

  return <main className="min-h-screen bg-[#F7F4FB] text-[#302744]">
    <MarketingNav active="redacao" />
    <div className="mx-auto max-w-6xl px-5 py-8 sm:px-6 sm:py-10">
      <Link href="/planos" className="text-sm font-semibold text-[#8065A9] hover:underline">← Voltar aos cursos</Link>
      <p className="mt-6 text-xs font-semibold uppercase tracking-[0.2em] text-[#8A70B8]">Planos e serviços</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Planos de mentoria</h1>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-[#756B83]">Escolha seu plano e compare as modalidades de pagamento disponíveis.</p>

      {products.length ? <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {products.map(product => {
          const productOptions = options.filter(option => option.product_id === product.id);
          return <article key={product.id} className="flex flex-col rounded-2xl border border-[#E3D9EF] bg-white p-5 shadow-sm">
            <h2 className="text-lg font-semibold">{product.title}</h2>
            {product.description ? <p className="mt-2 text-sm leading-5 text-[#756B83]">{product.description}</p> : null}
            <p className="mt-3 text-sm text-[#756B83]">{product.mentorship_credits} crédito(s) cadastrados no plano principal.</p>
            <div className="mt-4 flex-1 space-y-3">
              {productOptions.map(option => {
                const amount = Number(option.is_on_sale ? option.sale_price : option.price);
                return <div key={option.id} className="rounded-xl border border-[#E8DDF1] bg-[#FCFAFF] p-3">
                  <p className="font-semibold text-[#50386A]">{option.title}</p>
                  <p className="mt-1 text-xs leading-5 text-[#756B83]">{optionDescriptions[option.code] || "Modalidade de pagamento"}</p>
                  <p className="mt-2 text-xs text-[#756B83]">{option.monthly_mentorship_credits} crédito(s) liberados por mês{option.code === "annual_installment" ? " · "+option.installment_count+" parcelas" : ""}</p>
                  <div className="mt-2">{option.is_on_sale ? <p className="text-xs text-[#8A70B8] line-through">{money(Number(option.original_price))}</p> : null}<p className="text-xl font-extrabold text-[#8245A7]">{money(amount)}{option.code.includes("recurring") ? <span className="ml-1 text-xs font-semibold text-[#8A70B8]">/ mês</span> : null}</p></div>
                  <Link href={"/planos/comprar/"+product.id+"?optionId="+option.id} className="mt-3 inline-flex w-full justify-center rounded-xl bg-[#8A70B8] px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90">Escolher esta modalidade</Link>
                </div>;
              })}
              {!productOptions.length ? <Link href={"/planos/comprar/"+product.id} className="inline-flex w-full justify-center rounded-xl bg-[#8A70B8] px-4 py-3 text-sm font-semibold text-white">Ver opções de pagamento</Link> : null}
            </div>
          </article>;
        })}
      </div> : <div className="mt-6 rounded-xl border border-dashed border-[#DED3E9] bg-white p-8 text-center">
        <p className="font-semibold">Planos de mentoria em breve</p>
        <p className="mt-1 text-sm text-[#756B83]">As opções aparecerão aqui assim que forem publicadas no painel administrativo.</p>
      </div>}
    </div>
  </main>;
}
