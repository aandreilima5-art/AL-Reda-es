import Link from "next/link";
import { notFound } from "next/navigation";
import MarketingNav from "@/components/marketing-nav";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type Product = {
  id: string; title: string; description: string | null; product_type: string; price: number | string;
  essay_credits: number; monitoring_credits: number; mentorship_credits: number; accompaniment_credits: number;individual_monitoring_credits:number;
  interval_unit: string | null; interval_count: number;
};

const money = (value: number) => Number(value).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const intervals: Record<string, string> = { week: "semana", month: "mês", year: "ano" };

export default async function CoursePlansPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const supabase = await createSupabaseServerClient();
  const { data: course } = await supabase.from("courses").select("id,title,description").eq("slug", slug).eq("status", "published").eq("is_listed", true).maybeSingle();
  if (!course) notFound();

  const { data } = await supabase.from("billing_products")
    .select("id,title,description,product_type,price,essay_credits,monitoring_credits,mentorship_credits,accompaniment_credits,individual_monitoring_credits,interval_unit,interval_count")
    .eq("course_id", course.id).eq("is_active", true).order("price", { ascending: true });
  const products = (data || []) as Product[];

  return <main className="min-h-screen bg-[#EFF8FA] text-[#173B4A]">
    <MarketingNav active="redacao" />
    <div className="mx-auto max-w-6xl px-5 py-8 sm:px-6 sm:py-10">
      <Link href="/planos" className="text-sm font-semibold text-[#087F9B] hover:underline">← Todos os cursos</Link>
      <div data-rsa-page-title="cluster"><p className="mt-6 text-xs font-semibold uppercase tracking-[0.2em] text-[#087F9B]">Planos de redação</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#173B4A] sm:text-4xl">{course.title}</h1>
      {course.description ? <p className="mt-2 max-w-3xl text-sm leading-6 text-[#58717B]">{course.description}</p> : null}</div>

      {products.length ? <div className="mt-6 grid grid-cols-1 items-stretch gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {products.map(product => <article key={product.id} className="flex min-w-0 flex-col rounded-2xl border border-[#D4E8ED] bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#087F9B]">{product.product_type === "course_subscription" ? "Matrícula em curso" : product.product_type === "essay_subscription" ? "Plano periódico" : "Pacote de créditos"}</p>
          <h2 className="mt-2 text-lg font-semibold text-[#173B4A]">{product.title}</h2>
          {product.description ? <p className="mt-2 text-sm leading-5 text-[#58717B]">{product.description}</p> : null}
          <p className="mt-4 text-2xl font-semibold text-[#173B4A]">{money(Number(product.price))}</p>
          <div className="mt-3 flex-1 space-y-2 text-sm text-[#58717B]">
            {product.essay_credits > 0 ? <p><strong className="text-[#087F9B]">{product.essay_credits}</strong> {product.essay_credits === 1 ? "correção de redação" : "correções de redação"}</p> : null}
            {product.individual_monitoring_credits>0?<p>{product.individual_monitoring_credits} monitorias individuais de 30 min</p>:null}{product.monitoring_credits > 0 ? <p><strong className="text-[#075B46]">{product.monitoring_credits}</strong> {product.monitoring_credits === 1 ? "crédito" : "créditos"} de monitoria</p> : null}
            {product.mentorship_credits > 0 ? <p><strong>{product.mentorship_credits}</strong> créditos de mentoria</p> : null}
            {product.accompaniment_credits > 0 ? <p><strong>{product.accompaniment_credits}</strong> créditos de acompanhamento de simulados</p> : null}
            {product.product_type === "essay_credit_pack" ? <p>Pacote sem renovação automática.</p> : <p>Periodicidade: {product.interval_count > 1 ? product.interval_count + " " : ""}{intervals[product.interval_unit || "month"]}</p>}
          </div>
          <Link href={"/planos/comprar/" + product.id} className="mt-5 inline-flex w-full justify-center rounded-xl bg-[#087F9B] px-4 py-3 text-sm font-semibold text-white transition hover:opacity-90">{product.product_type === "course_subscription" ? "Ver opções de matrícula" : "Ver opções de pagamento"}</Link>
        </article>)}
      </div> : <div className="mt-6 rounded-xl border border-dashed border-[#BFD9E0] bg-white p-8 text-center">
        <p className="font-semibold text-[#173B4A]">Planos em breve</p>
        <p className="mt-1 text-sm text-[#58717B]">Ainda não há planos ativos associados a este curso.</p>
      </div>}

      <div className="mt-8 rounded-xl border border-[#BFD9E0] bg-[#E5F3F5] p-5">
        <p className="text-sm font-semibold text-[#173B4A]">Ainda não tem conta?</p>
        <p className="mt-1 text-sm text-[#58717B]">Crie sua conta gratuitamente antes de concluir a compra.</p>
        <div className="mt-3 flex flex-wrap gap-2"><Link href="/cadastro" className="rounded-lg bg-[#087F9B] px-4 py-2 text-sm font-semibold text-white">Criar conta</Link><Link href="/login" className="rounded-lg border border-[#087F9B] px-4 py-2 text-sm font-semibold text-[#087F9B]">Entrar</Link></div>
      </div>
    </div>
  </main>;
}
