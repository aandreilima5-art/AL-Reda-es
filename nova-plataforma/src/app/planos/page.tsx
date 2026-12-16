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
  const inferCourseTitle = (product: Product) => {
    const linkedTitle = product.courses?.[0]?.title?.trim();
    if (linkedTitle) return linkedTitle;
    const label = `${product.title} ${product.description || ""}`.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
    if (/PM\s*[-–]?\s*PE|POLICIA MILITAR DE PERNAMBUCO/.test(label)) return "PM-PE";
    if (/ENEM/.test(label)) return "ENEM";
    return "Curso";
  };

  const courseGroups = Array.from(
    courseProducts.reduce((groups, product) => {
      const courseTitle = inferCourseTitle(product);
      const key = product.course_id || courseTitle;
      const existing = groups.get(key);
      if (existing) {
        existing.products.push(product);
        if (existing.title === "Curso" && courseTitle !== "Curso") existing.title = courseTitle;
      } else groups.set(key, { title: courseTitle, products: [product] });
      return groups;
    }, new Map<string, { title: string; products: Product[] }>())
  ).map(([key, group]) => ({ key, ...group })).sort((a, b) => a.title.localeCompare(b.title, "pt-BR"));

  const planColumns = [
    ...courseGroups.map(group => ({
      key: String(group.key),
      title: group.title,
      description: `Planos e opções disponíveis para ${group.title}.`,
      products: group.products
    })),
    ...(standaloneProducts.length ? [{
      key: "standalone",
      title: "Pacotes avulsos",
      description: "Planos e créditos que não estão vinculados a um curso específico.",
      products: standaloneProducts
    }] : [])
  ];

  const renderProduct = (product: Product, compact = false) => <article key={product.id} className={`min-w-0 rounded-2xl border border-[#D4E8ED] bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${compact ? "p-4" : "p-6"}`}>
    <p className={`text-xs font-semibold uppercase tracking-wide ${activeTab === "mentoria" ? "text-[#8A70B8]" : "text-[#087F9B]"}`}>
      {product.product_type === "course_subscription" ? "Matrícula em curso" : product.product_type === "essay_subscription" ? "Plano periódico" : "Pacote de créditos"}
    </p>
    <h2 className={`mt-1 font-semibold text-[#173B4A] ${compact ? "text-base" : "text-xl"}`}>{product.title}</h2>
    <div className={`mt-1 text-sm leading-5 text-[#58717B] ${compact ? "min-h-0" : "min-h-12"}`}>
      {product.product_type === "course_subscription" ? <p className="font-medium text-[#173B4A]">Curso: {inferCourseTitle(product)}</p> : null}
      {product.description ? <p className={product.product_type === "course_subscription" ? "mt-1" : ""}>{product.description}</p> : product.product_type !== "course_subscription" ? <p>{activeTab === "mentoria" ? "Créditos exclusivos para sessões individuais de mentoria." : "Créditos para correção, monitoria de redação e acompanhamento de simulados."}</p> : null}
    </div>
    <p className={`mt-3 font-semibold text-[#173B4A] ${compact ? "text-2xl" : "text-3xl"}`}>{money(Number(product.price))}</p>
    <div className={`mt-2 space-y-1.5 text-sm text-[#58717B]`}>
      {product.essay_credits > 0 ? <p className="text-lg font-semibold text-[#173B4A]"><strong className="text-[#087F9B]">{product.essay_credits}</strong> {product.essay_credits === 1 ? "correção de redação" : "correções de redação"}</p> : null}
      {product.monitoring_credits > 0 ? <div className="inline-flex max-w-full items-center gap-2 rounded-full border border-[#075B46] bg-[#075B46] px-3 py-1.5 text-xs font-bold text-white shadow-sm"><span className="rounded-full bg-white/20 px-2 py-0.5 text-white">{product.monitoring_credits} {product.monitoring_credits === 1 ? "crédito" : "créditos"}</span><span>de monitoria incluídos</span></div> : null}
      {product.accompaniment_credits > 0 ? <p><strong className="text-[#087F9B]">{product.accompaniment_credits}</strong> créditos de acompanhamento de simulados</p> : null}
      {product.mentorship_credits > 0 ? <p><strong className="text-[#8A70B8]">{product.mentorship_credits}</strong> créditos de mentoria</p> : null}
      {product.mentorship_credits > 0 ? <p className="text-xs">Cada encontro confirmado utiliza 1 crédito.</p> : null}
      {product.product_type === "essay_subscription" || product.product_type === "course_subscription" ? <p>Periodicidade: {product.interval_count > 1 ? product.interval_count + " " : ""}{intervals[product.interval_unit || "month"]}</p> : <p>Pacote sem renovação automática.</p>}
      {product.product_type === "course_subscription" ? <p className="mt-2 text-xs">A matrícula e os créditos incluídos são liberados após a confirmação do pagamento.</p> : null}
    </div>
    <Link href={"/planos/comprar/" + product.id} className={`mt-4 inline-flex w-full justify-center rounded-xl px-4 py-2.5 text-sm font-semibold text-white transition hover:opacity-90 ${activeTab === "mentoria" ? "bg-[#8A70B8]" : "bg-[#087F9B]"}`}>{product.product_type === "course_subscription" ? "Ver opções de matrícula" : "Ver opções de pagamento"}</Link>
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

      <div className="mt-6 rounded-2xl border border-[#BFD9E0] bg-[#E5F3F5] p-5"><p className="text-sm font-semibold text-[#173B4A]">Antes de comprar, crie sua conta ou entre na plataforma.</p><p className="mt-1 text-sm leading-6 text-[#58717B]">A compra exige uma conta cadastrada. Se ainda não tiver uma, faça seu cadastro gratuito; sua conta será ativada como aluno somente após a confirmação do pagamento.</p><div className="mt-3 flex flex-wrap gap-3"><Link href="/cadastro" className="rounded-lg bg-[#087F9B] px-4 py-2 text-sm font-semibold text-white">Criar conta</Link><Link href="/login" className="rounded-lg border border-[#087F9B] px-4 py-2 text-sm font-semibold text-[#087F9B]">Já tenho conta</Link></div></div>\n\n      <div className="mt-9 inline-flex rounded-2xl border border-[#D4E8ED] bg-white p-1.5 shadow-sm" role="tablist" aria-label="Categoria de planos">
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
            : "Veja primeiro quantas correções de redação estão incluídas. Quando houver monitoria, ela aparece como um benefício adicional identificado à parte — não como redações extras."}
        </p>
      </div>

      <div className="mt-6 space-y-4 pb-4">
        {courseGroups.map(group => <section key={String(group.key)} className="w-full min-w-0">
          <div className="mb-2 flex items-center gap-2 px-1">
            <h2 className="text-xs font-bold uppercase tracking-wide text-[#58717B]">{group.title}</h2>
            <span className="h-px flex-1 bg-[#D4E8ED]" />
          </div>
          {group.products.length ? (
            <div className="grid grid-cols-1 items-stretch gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {group.products.map(product => renderProduct(product, true))}
            </div>
          ) : <p className="text-sm text-[#71858D]">Novos planos deste curso aparecerão aqui quando forem publicados.</p>}
        </section>)}
        {standaloneProducts.length ? <section className="w-full min-w-0 pt-2">
          <div className="mb-2 flex items-center gap-2 px-1">
            <h2 className="text-xs font-bold uppercase tracking-wide text-[#58717B]">Pacotes avulsos</h2>
            <span className="h-px flex-1 bg-[#D4E8ED]" />
          </div>
          <div className="grid grid-cols-1 items-stretch gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {standaloneProducts.map(product => renderProduct(product, true))}
          </div>
        </section> : null}
      </div>

      {!visibleProducts.length ? <div className="mt-6 rounded-2xl border border-dashed border-[#BFD9E0] bg-white p-10 text-center">
        <p className="font-semibold text-[#173B4A]">Planos disponíveis em breve</p>
        <p className="mt-2 text-sm text-[#58717B]">{activeTab === "mentoria" ? "Ainda não há pacotes de acompanhamento/mentoria publicados." : "Ainda não há planos de redação publicados."}</p>
      </div> : null}

      <p className="mt-8 text-xs leading-5 text-[#71858D]">Você pode pagar por PIX, com análise do comprovante pela equipe, ou por cartão de crédito em checkout seguro do Asaas. Créditos e matrículas são liberados após a confirmação do pagamento.</p>
    </div>
  </main>;
}
