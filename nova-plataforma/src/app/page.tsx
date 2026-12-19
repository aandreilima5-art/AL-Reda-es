import Link from "next/link";
import MarketingNav from "@/components/marketing-nav";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const features = [
  ["Temas para praticar", "Propostas direcionadas aos principais concursos e bancas."],
  ["Correção especializada", "Análises detalhadas, notas e comentários para evoluir."],
  ["Monitorias", "Encontros para tirar dúvidas e aprimorar sua escrita."],
];

export default async function HomePage() {
  const supabase = await createSupabaseServerClient();
  const { data: testimonials } = await supabase.from("student_testimonials").select("id, student_name, course_name, feedback, score_label, photo_path").eq("is_published", true).eq("show_home", true).order("sort_order").order("created_at", { ascending: false }).limit(6);
  const reviews = (testimonials || []).map((item) => ({ ...item, photo_url: item.photo_path ? supabase.storage.from("student-testimonials").getPublicUrl(item.photo_path).data.publicUrl : null }));
  const { data: featuredPlan } = await supabase.from("billing_products")
    .select("id,title,description,price,original_price,is_on_sale,essay_credits,monitoring_credits,mentorship_credits,featured_payment_option_code")
    .eq("is_active", true).eq("is_featured_public", true).maybeSingle();
  const { data: featuredOption } = featuredPlan?.featured_payment_option_code
    ? await supabase.from("billing_product_payment_options")
        .select("id,title,price,original_price,is_on_sale,sale_price,code,monthly_mentorship_credits")
        .eq("product_id", featuredPlan.id).eq("code", featuredPlan.featured_payment_option_code).eq("is_active", true).maybeSingle()
    : { data: null };
  const featuredPrice = featuredOption
    ? Number(featuredOption.is_on_sale && featuredOption.sale_price != null ? featuredOption.sale_price : featuredOption.price)
    : Number(featuredPlan?.price || 0);
  const featuredOriginal = featuredOption
    ? Number(featuredOption.original_price ?? featuredOption.price)
    : Number(featuredPlan?.original_price ?? featuredPlan?.price ?? 0);
  const featuredDiscounted = Boolean((featuredOption?.is_on_sale || featuredPlan?.is_on_sale) && featuredOriginal > featuredPrice);
  const featuredCheckout = featuredPlan
    ? "/planos/comprar/" + featuredPlan.id + (featuredOption ? "?optionId=" + featuredOption.id : "")
    : "/planos";
  return (
    <main className="rsa-marketing-page min-h-screen overflow-hidden bg-[#0b2238] text-white">
      <MarketingNav active="redacao" />
      <section className="relative isolate border-b border-white/10 bg-[linear-gradient(115deg,#102d49_0%,#0b2238_55%,#182746_100%)]">
        <div className="pointer-events-none absolute inset-0 -z-10 opacity-[.13]" style={{backgroundImage:"linear-gradient(rgba(255,255,255,.35) 1px,transparent 1px)",backgroundSize:"100% 42px"}} />
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-6 py-20 md:grid-cols-[1.05fr_.95fr] md:py-28">
          <div>
            <span className="inline-flex rounded-full border border-[#20d6a0]/40 bg-[#20d6a0]/10 px-4 py-2 text-xs font-bold uppercase tracking-[.16em] text-[#69f0c4]">Preparação para concursos</span>
            <h1 className="mt-7 max-w-2xl text-5xl font-black leading-[1.04] tracking-tight sm:text-6xl lg:text-7xl">Sua redação pode ser o <span className="text-[#ffb4b0]">diferencial</span> na aprovação.</h1>
            <p className="mt-6 max-w-xl text-lg leading-8 text-slate-300">Pratique com temas direcionados, receba correções detalhadas e acompanhe sua evolução para chegar mais preparado à prova.</p>
            <div className="mt-9 flex flex-wrap gap-3"><Link href="/cadastro" className="rounded-full bg-[#20d6a0] px-7 py-4 font-bold text-[#06283a] shadow-lg transition hover:-translate-y-0.5 hover:bg-[#49e8b9]">Começar agora →</Link><Link href="/planos" className="rounded-full border border-white/25 px-7 py-4 font-semibold text-white hover:bg-white/10">Conhecer os planos</Link></div>
          </div>
          <div className="relative mx-auto w-full max-w-lg">
            <div className="absolute -inset-8 rounded-full bg-[#7c5ac7]/20 blur-3xl" />
            <div className="relative rotate-[-2deg] rounded-2xl bg-[#fffdf8] p-6 text-slate-700 shadow-2xl sm:p-8">
              <div className="flex items-center justify-between border-b border-slate-200 pb-4"><div><p className="text-xs font-bold uppercase tracking-widest text-slate-400">Redação • Correção</p><p className="mt-1 font-bold text-slate-800">Texto dissertativo</p></div><span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-700">Corrigida</span></div>
              <div className="mt-6 space-y-4 text-sm leading-7 text-slate-600"><p className="border-l-2 border-[#8b72c7] pl-4">A educação e o acesso à informação são ferramentas fundamentais para a transformação social...</p><p className="border-l-2 border-[#20b98c] pl-4">Nesse contexto, é necessário compreender os desafios que impedem a democratização desse acesso.</p><p className="border-l-2 border-[#f0a19a] pl-4">Portanto, ações coordenadas podem contribuir para uma sociedade mais justa.</p></div>
              <div className="mt-7 flex items-end justify-between border-t border-slate-200 pt-5"><div><p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Desempenho</p><p className="mt-1 text-xs text-slate-500">Você está evoluindo!</p></div><div className="text-right"><span className="text-5xl font-black tracking-tight text-[#d65c55]">920</span><p className="text-xs font-semibold text-slate-400">de 1000 pontos</p></div></div>
            </div>
            <div className="absolute -right-3 -top-6 rotate-6 rounded-2xl border-4 border-white bg-[#fffdf8] px-4 py-3 text-center text-[#c94f48] shadow-xl sm:-right-7"><p className="text-3xl font-black">9,2</p><p className="text-[10px] font-bold uppercase">Nota final</p></div>
          </div>
        </div>
      </section>
      {featuredPlan ? <section className="border-b border-white/10 bg-[#101f38] px-6 py-14 md:py-16">
        <div className="mx-auto max-w-5xl">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-bold uppercase tracking-[.2em] text-[#c4b5fd]">Oferta em destaque</p>
            <h2 className="mt-3 text-3xl font-black text-white sm:text-4xl">Comece pelo plano ideal para sua evolução.</h2>
          </div>
          <article className="mx-auto mt-8 max-w-2xl rounded-3xl border border-[#a78bfa]/40 bg-gradient-to-br from-[#292448] via-[#172b45] to-[#103c50] p-6 shadow-2xl sm:p-8">
            <p className="text-xs font-bold uppercase tracking-wider text-[#c4b5fd]">Plano principal</p>
            <h3 className="mt-2 text-2xl font-extrabold text-white">{featuredPlan.title}</h3>
            {featuredPlan.description ? <p className="mt-2 text-sm leading-6 text-slate-300">{featuredPlan.description}</p> : null}
            {featuredOption ? <p className="mt-4 text-sm font-semibold text-[#d8c9ff]">{featuredOption.title}</p> : null}
            {featuredDiscounted ? <p className="mt-3 text-sm text-slate-400 line-through">{featuredOriginal.toLocaleString("pt-BR",{style:"currency",currency:"BRL"})}{featuredOption?.code.includes("recurring") ? " / mês" : ""}</p> : null}
            <p className="mt-1 text-4xl font-black text-white">{featuredPrice.toLocaleString("pt-BR",{style:"currency",currency:"BRL"})}<span className="ml-2 text-sm font-semibold text-slate-300">{featuredOption?.code.includes("recurring") ? "/ mês" : ""}</span></p>
            {featuredDiscounted ? <p className="mt-1 text-xs font-semibold text-[#c4b5fd]">Condição especial disponível</p> : null}
            {featuredPlan.essay_credits > 0 || featuredPlan.monitoring_credits > 0 || featuredPlan.mentorship_credits > 0 || featuredOption?.monthly_mentorship_credits ? <div className="mt-4 flex flex-wrap gap-3 text-xs text-slate-200">
              {featuredPlan.essay_credits > 0 ? <span>{featuredPlan.essay_credits} correções</span> : null}
              {featuredPlan.monitoring_credits > 0 ? <span>{featuredPlan.monitoring_credits} monitorias</span> : null}
              {(featuredOption?.monthly_mentorship_credits || featuredPlan.mentorship_credits) > 0 ? <span>{featuredOption?.monthly_mentorship_credits || featuredPlan.mentorship_credits} créditos de mentoria</span> : null}
            </div> : null}
            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <Link href={featuredCheckout} className="inline-flex flex-1 justify-center rounded-full bg-[#a78bfa] px-6 py-3.5 text-sm font-extrabold text-[#1d1530] transition hover:bg-[#c4b5fd]">Escolher este plano</Link>
              <Link href="/planos" className="inline-flex flex-1 justify-center rounded-full border border-white/25 px-6 py-3.5 text-sm font-semibold text-white hover:bg-white/10">Ver todos os planos</Link>
            </div>
          </article>
        </div>
      </section> : null}
      <section className="mx-auto max-w-7xl px-6 py-16 md:py-20">
        <p className="text-xs font-bold uppercase tracking-[.2em] text-[#a78bfa]">Tudo em um só lugar</p><h2 className="mt-3 text-3xl font-bold sm:text-4xl">Treine com direção. Evolua com consistência.</h2>
        <div className="mt-9 grid gap-4 md:grid-cols-3">{features.map(([title,body],i)=><article key={title} className="rounded-2xl border border-white/10 bg-white/[.045] p-6"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#a78bfa]/15 font-black text-[#c4b5fd]">0{i+1}</span><h3 className="mt-5 text-lg font-bold">{title}</h3><p className="mt-2 text-sm leading-6 text-slate-300">{body}</p></article>)}</div>
        <div className="mt-12 flex flex-col items-start justify-between gap-5 rounded-3xl border border-[#a78bfa]/25 bg-gradient-to-r from-[#392b5b]/70 to-[#103c50]/70 p-8 md:flex-row md:items-center"><div><p className="text-sm font-bold text-[#c4b5fd]">Precisa de orientação nos estudos?</p><h2 className="mt-2 text-2xl font-bold">Conheça nossa área de mentoria.</h2></div><Link href="/mentoria" className="rounded-full bg-[#a78bfa] px-6 py-3 font-bold text-[#1d1530] hover:bg-[#c4b5fd]">Explorar mentoria →</Link></div>
      </section>
      {reviews.length ? <section className="border-t border-white/10 bg-[#081b2d] px-6 py-16"><div className="mx-auto max-w-7xl"><p className="text-xs font-bold uppercase tracking-[.2em] text-[#a78bfa]">Quem já estudou com a gente</p><h2 className="mt-3 text-3xl font-bold text-white sm:text-4xl">Histórias reais. Resultados que inspiram.</h2><div className="mt-9 grid gap-5 md:grid-cols-2 lg:grid-cols-3">{reviews.map((item) => <article key={item.id} className="rounded-2xl border border-white/10 bg-white/[.06] p-6"><div className="flex items-center gap-4">{item.photo_url ? <img src={item.photo_url} alt={item.student_name} className="h-14 w-14 rounded-full border-2 border-[#20d6a0]/50 object-cover"/> : null}<div><h3 className="font-bold text-white">{item.student_name}</h3><p className="text-xs text-slate-400">{item.course_name || "Aluno Redações S.A."}</p>{item.score_label ? <p className="mt-1 text-sm font-bold text-[#69f0c4]">{item.score_label}</p> : null}</div></div><p className="mt-5 text-sm leading-7 text-slate-300">“{item.feedback}”</p></article>)}</div></div></section> : null}
      <footer className="border-t border-white/10 px-6 py-8 text-center text-xs text-slate-400">© {new Date().getFullYear()} Redações S.A. • Educação e preparação.</footer>
    </main>
  );
}