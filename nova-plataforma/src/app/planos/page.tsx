import Link from "next/link";
import MarketingNav from "@/components/marketing-nav";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const money = (value: number) => Number(value).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const intervals: Record<string, string> = { week: "semana", month: "mês", year: "ano" };

type Product = {
  id: string;
  product_type: string;
  title: string;
  description: string | null;
  price: number | string;
  essay_credits: number;
  monitoring_credits: number;
  mentorship_credits: number;
  accompaniment_credits: number;
  interval_unit: string | null;
  interval_count: number;
  display_location: "redacao" | "mentoria" | "both";
  course_id?: string | null;
  courses?: { title: string }[] | null;
};

export default async function PublicPlansPage({ searchParams }: { searchParams: Promise<{ submitted?: string; scholarship?: string; aba?: string }> }) {
  const supabase = await createSupabaseServerClient();
  const [{ data }, params] = await Promise.all([
    supabase.from("billing_products").select("id,product_type,title,description,price,essay_credits,monitoring_credits,mentorship_credits,accompaniment_credits,interval_unit,interval_count,display_location,course_id,courses(title)")
      .eq("is_active", true).in("product_type", ["essay_subscription", "essay_credit_pack", "mentorship_credit_pack", "course_subscription"]).order("price", { ascending: true }),
    searchParams
  ]);

  const products = (data || []) as Product[];
  const activeTab = params.aba === "mentoria" ? "mentoria" : "redacao";
  const visibleProducts = products.filter(product =>
    product.product_type === "course_subscription" || product.display_location === "both" || product.display_location === activeTab
  );
  const courseProducts = visibleProducts.filter(product => product.product_type === "course_subscription");
  const standaloneProducts = visibleProducts.filter(product => product.product_type !== "course_subscription");
  const courseGroups = Array.from(
    courseProducts.reduce((groups, product) => {
      const courseTitle = product.courses?.[0]?.title || "Curso";
      const key = product.course_id || courseTitle;
      const existing = groups.get(key);
      if (existing) existing.products.push(product);
      else groups.set(key, { title: courseTitle, products: [product] });
      return groups;
    }, new Map<string, { title: string; products: Product[] }>())
  ).map(([key, group]) => ({ key, ...group })).sort((a, b) => a.title.localeCompare(b.title, "pt-BR"));

  const renderProduct = (product: Product) => <article key={product.id} className="rounded-2xl border border-[#D4E8ED] bg-white p-6 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
    <p className={`text-xs font-semibold uppercase tracking-wide ${activeTab === "mentoria" ? "text-[#8A70B8]" : "text-[#087F9B]"}`}>
      {product.product_type === "course_subscription" ? "Matrícula em curso" : product.product_type === "essay_subscription" ? "Plano periódico" : "Pacote de créditos"}
    </p>
    <h2 className="mt-2 text-xl font-semibold text-[#173B4A]">{product.title}</h2>
    <div className="mt-2 min-h-12 text-sm leading-6 text-[#58717B]">
      {product.product_type === "course_subscription" ? <p className="font-medium text-[#173B4A]">Curso: {product.courses?.[0]?.title || "curso selecionado"}</p> : null}
      {product.description ? <p className={product.product_type === "course_subscription" ? "mt-1" : ""}>{product.description}</p> : product.product_type !== "course_subscription" ? <p>{activeTab === "mentoria" ? "Créditos exclusivos para sessões individuais de mentoria." : "Créditos para correção, monitoria de redação e acompanhamento de simulados."}</p> : null}
    </div>
    <p className="mt-5 text-3xl font-semibold text-[#173B4A]">{money(Number(product.price))}</p>
    <div className="mt-3 space-y-1 text-sm text-[#58717B]">
      {product.essay_credits > 0 ? <p><strong className="text-[#087F9B]">{product.essay_credits}</strong> créditos de correção</p> : null}
      {product.monitoring_credits > 0 ? <p><strong className="text-[#087F9B]">{product.monitoring_credits}</strong> créditos de monitoria de redação</p> : null}
      {product.accompaniment_credits > 0 ? <p><strong className="text-[#087F9B]">{product.accompaniment_credits}</strong> créditos de acompanhamento de simulados</p> : null}
      {product.mentorship_credits > 0 ? <p><strong className="text-[#8A70B8]">{product.mentorship_credits}</strong> créditos de mentoria</p> : null}
      {product.mentorship_credits > 0 ? <p className="text-xs">Cada encontro confirmado utiliza 1 crédito.</p> : null}
      {product.product_type === "essay_subscription" || product.product_type === "course_subscription" ? <p>Periodicidade: {product.interval_count > 1 ? product.interval_count + " " : ""}{intervals[product.interval_unit || "month"]}</p> : <p>Pacote sem renovação automática.</p>}
      {product.product_type === "course_subscription" ? <p className="mt-2 text-xs">A matrícula e os créditos incluídos são liberados após a confirmação do pagamento.</p> : null}
    </div>
    <Link href={"/planos/comprar/" + product.id} className={`mt-6 inline-flex w-full justify-center rounded-xl px-4 py-3 text-sm font-semibold text-white transition hover:opacity-90 ${activeTab === "mentoria" ? "bg-[#8A70B8]" : "bg-[#087F9B]"}`}>{product.product_type === "course_subscription" ? "Matricular-se" : "Comprar por PIX"}</Link>
  </article>;

  return <main className="min-h-screen bg-[#EFF8FA] text-[#173B4A]">
    <MarketingNav active="redacao" />
    <div className="mx-auto max-w-6xl px-6 py-14">
      <Link href="/" className="text-sm font-semibold text-[#087F9B] hover:underline">← Voltar ao início</Link>
      <p className="mt-10 text-xs font-semibold uppercase tracking-[0.2em] text-[#087F9B]">Redações S.A.</p>
      <h1 className="mt-2 text-4xl font-semibold tracking-tight text-[#173B4A]">Planos e serviços</h1>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-[#58717B]">Escolha entre os planos de redação e os planos de mentoria. Cada modalidade tem sua própria área e seus créditos são independentes.</p>

      {params.scholarship ? <p role="status" className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">Bolsa integral aplicada! Seus créditos foram liberados automaticamente na sua conta.</p> : null}
      {params.submitted ? <p role="status" className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">Comprovante enviado com o desconto aplicado! Seu pedido está aguardando análise.</p> : null}

      <div className="mt-9 inline-flex rounded-2xl border border-[#D4E8ED] bg-white p-1.5 shadow-sm" role="tablist" aria-label="Categoria de planos">
        <Link href="/planos?aba=redacao" role="tab" aria-selected={activeTab === "redacao"}
          className={`rounded-xl px-6 py-3 text-sm font-semibold transition ${activeTab === "redacao" ? "bg-[#087F9B] text-white shadow-sm" : "text-[#58717B] hover:bg-[#EFF8FA]"}`}>
          Planos de redação
        </Link>
        <Link href="/planos?aba=mentoria" role="tab" aria-selected={activeTab === "mentoria"}
          className={`rounded-xl px-6 py-3 text-sm font-semibold transition ${activeTab === "mentoria" ? "bg-[#8A70B8] text-white shadow-sm" : "text-[#58717B] hover:bg-[#F4F0FA]"}`}>
          Planos de mentoria
        </Link>
      </div>

      <div className="mt-6 rounded-2xl border border-[#D4E8ED] bg-white/80 p-5">
        <p className="text-sm font-semibold text-[#173B4A]">{activeTab === "mentoria" ? "Mentoria individual" : "Correção e monitoria de redação"}</p>
        <p className="mt-1 text-sm leading-6 text-[#58717B]">
          {activeTab === "mentoria"
            ? "Adquira créditos exclusivos para encontros individuais com seu mentor. Eles não se misturam aos créditos de correção, monitoria de redação ou acompanhamento de simulados."
            : "Escolha créditos para correção e monitoria de redação. Os créditos de acompanhamento de simulados e de mentoria são carteiras separadas."}
        </p>
      </div>

      {courseGroups.map(group => <section key={group.key} className="mt-10">
        <div className="mb-5 border-b border-[#D4E8ED] pb-3">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#087F9B]">Planos do curso</p>
          <h2 className="mt-1 text-2xl font-semibold text-[#173B4A]">{group.title}</h2>
          <p className="mt-1 text-sm text-[#58717B]">Escolha o plano para este curso. Os planos de outros cursos aparecem em seções separadas.</p>
        </div>
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">{group.products.map(renderProduct)}</div>
      </section>)}

      {standaloneProducts.length > 0 ? <section className="mt-10">
        <div className="mb-5 border-b border-[#D4E8ED] pb-3">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#087F9B]">Sem vínculo com curso específico</p>
          <h2 className="mt-1 text-2xl font-semibold text-[#173B4A]">Pacotes e planos avulsos</h2>
        </div>
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">{standaloneProducts.map(renderProduct)}</div>
      </section> : null}

      {!visibleProducts.length ? <div className="mt-6 rounded-2xl border border-dashed border-[#BFD9E0] bg-white p-10 text-center">
        <p className="font-semibold text-[#173B4A]">Planos disponíveis em breve</p>
        <p className="mt-2 text-sm text-[#58717B]">{activeTab === "mentoria" ? "Ainda não há pacotes de acompanhamento/mentoria publicados." : "Ainda não há planos de redação publicados."}</p>
      </div> : null}

      <p className="mt-8 text-xs leading-5 text-[#71858D]">Os pagamentos são realizados por PIX. O acesso e os créditos são liberados após a conferência e aprovação do comprovante pela equipe.</p>
    </div>
  </main>;
}
