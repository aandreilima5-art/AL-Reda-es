import {HomeFrame,HomeContent} from "@/components/home-composer";
import {normalizeHome} from "@/lib/home-layout";
import type {Metadata} from "next";
import {getPublicDesign} from "@/lib/platform-design-server";
import {heroDefaults,safeHref} from "@/lib/platform-design";
import PublicBanners from "@/components/public-banners";
import Link from "next/link";
import MarketingNav from "@/components/marketing-nav";
import InstallApp from "@/components/pwa-install";
import {getPublicTestimonials} from "@/lib/public-content";

const features = [
  ["Temas para praticar", "Propostas direcionadas aos principais concursos e bancas."],
  ["Correção especializada", "Análises detalhadas, notas e comentários para evoluir."],
  ["Monitorias", "Encontros para tirar dúvidas e aprimorar sua escrita."],
];

export default async function HomePage() {
  const [reviews,{design,banners}]=await Promise.all([getPublicTestimonials(),getPublicDesign()]);
  const config=design.redacao, hero={...heroDefaults.redacao,...config};
  if(config.home){const home=normalizeHome(config.home,"redacao",config);return <main className="rsa-marketing-page min-h-screen"><HomeFrame layout={home}><MarketingNav active="redacao" home={home}/><InstallApp variant="home"/><HomeContent layout={home} brand="redacao" banners={banners} reviews={reviews}/></HomeFrame></main>;}
  return (
    <main className="rsa-marketing-page rsa-home-page min-h-screen overflow-hidden bg-[#0b2238] text-white">
      <MarketingNav active="redacao" />
      <InstallApp variant="home"/>
      <PublicBanners brand="redacao" banners={banners} placement="top"/>
      <section className="rsa-public-hero relative isolate border-b">
        <div className="pointer-events-none absolute inset-0 -z-10 opacity-[.13]" style={{backgroundImage:"linear-gradient(rgba(255,255,255,.35) 1px,transparent 1px)",backgroundSize:"100% 42px"}} />
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-6 py-20 md:grid-cols-[1.05fr_.95fr] md:py-28">
          <div>
            <span className="inline-flex rsa-public-kicker rounded-full border px-4 py-2 text-xs font-bold uppercase tracking-[.16em] text-[#69f0c4]">{hero.hero_kicker}</span>
            <h1 className="mt-7 max-w-2xl text-5xl font-black leading-[1.04] tracking-tight sm:text-6xl lg:text-7xl">{config.hero_title||<>Sua redação pode ser o <span className="rsa-public-emphasis text-[#ffb4b0]">diferencial</span> na aprovação.</>}</h1>
            <p className="mt-6 max-w-xl text-lg leading-8 text-slate-300">{hero.hero_body}</p>
            <div className="mt-9 flex flex-wrap gap-3"><Link href={safeHref(hero.hero_cta_href)||"/cadastro"} className="rounded-full bg-[#20d6a0] px-7 py-4 font-bold text-[#06283a] shadow-lg transition hover:-translate-y-0.5 hover:bg-[#49e8b9]">{hero.hero_cta} →</Link><Link href="/planos" className="rsa-public-secondary rounded-full border px-7 py-4 font-semibold text-white hover:bg-white/10">Conhecer os planos</Link></div>
          </div>
          <div className="relative mx-auto w-full max-w-lg">
            <div className="absolute -inset-8 rounded-full bg-[#7c5ac7]/20 blur-3xl" />
            <div className="rsa-hero-preview relative rotate-[-2deg] rounded-2xl bg-[#fffdf8] p-6 text-slate-700 shadow-2xl sm:p-8">
              <div className="flex items-center justify-between border-b border-slate-200 pb-4"><div><p className="text-xs font-bold uppercase tracking-widest text-slate-400">Redação • Correção</p><p className="mt-1 font-bold text-slate-800">Texto dissertativo</p></div><span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-700">Corrigida</span></div>
              <div className="mt-6 space-y-4 text-sm leading-7 text-slate-600"><p className="border-l-2 border-[#8b72c7] pl-4">A educação e o acesso à informação são ferramentas fundamentais para a transformação social...</p><p className="border-l-2 border-[#20b98c] pl-4">Nesse contexto, é necessário compreender os desafios que impedem a democratização desse acesso.</p><p className="border-l-2 border-[#f0a19a] pl-4">Portanto, ações coordenadas podem contribuir para uma sociedade mais justa.</p></div>
              <div className="mt-7 flex items-end justify-between border-t border-slate-200 pt-5"><div><p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Desempenho</p><p className="mt-1 text-xs text-slate-500">Você está evoluindo!</p></div><div className="text-right"><span className="text-5xl font-black tracking-tight text-[#d65c55]">920</span><p className="text-xs font-semibold text-slate-400">de 1000 pontos</p></div></div>
            </div>
            <div className="rsa-hero-score absolute -right-3 -top-6 rotate-6 rounded-2xl border-4 border-white bg-[#fffdf8] px-4 py-3 text-center text-[#c94f48] shadow-xl sm:-right-7"><p className="text-3xl font-black">9,2</p><p className="text-[10px] font-bold uppercase">Nota final</p></div>
          </div>
        </div>
      </section>
      <PublicBanners brand="redacao" banners={banners} placement="below_hero"/>
      {config.show_features!==false&&<section className="mx-auto max-w-7xl px-6 py-16 md:py-20">
        <p className="text-xs font-bold uppercase tracking-[.2em] text-[#a78bfa]">Tudo em um só lugar</p><h2 className="mt-3 text-3xl font-bold sm:text-4xl">Treine com direção. Evolua com consistência.</h2>
        <div className="mt-9 grid gap-4 md:grid-cols-3">{features.map(([title,body],i)=><article key={title} className="rounded-2xl border border-white/10 bg-white/[.045] p-6"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#a78bfa]/15 font-black text-[#c4b5fd]">0{i+1}</span><h3 className="mt-5 text-lg font-bold">{title}</h3><p className="mt-2 text-sm leading-6 text-slate-300">{body}</p></article>)}</div>
        <div className="mt-12 flex flex-col items-start justify-between gap-5 rounded-3xl border border-[#a78bfa]/25 bg-gradient-to-r from-[#392b5b]/70 to-[#103c50]/70 p-8 md:flex-row md:items-center"><div><p className="text-sm font-bold text-[#c4b5fd]">Precisa de orientação nos estudos?</p><h2 className="mt-2 text-2xl font-bold">Conheça nossa área de mentoria.</h2></div><Link href="/mentoria" className="rounded-full bg-[#a78bfa] px-6 py-3 font-bold text-[#1d1530] hover:bg-[#c4b5fd]">Explorar mentoria →</Link></div>
      </section>}
      {config.show_testimonials!==false&&reviews.length ? <section className="rsa-testimonial-section border-t px-6 py-16"><div className="mx-auto max-w-7xl"><p className="text-xs font-bold uppercase tracking-[.2em] text-[#a78bfa]">Quem já estudou com a gente</p><h2 className="mt-3 text-3xl font-bold text-white sm:text-4xl">Histórias reais. Resultados que inspiram.</h2><div className="mt-9 grid gap-5 md:grid-cols-2 lg:grid-cols-3">{reviews.map((item) => <article key={item.id} className="rsa-testimonial-card rounded-2xl border border-white/10 bg-white/[.06] p-6"><div className="flex items-center gap-4">{item.photo_url ? <img src={item.photo_url} alt={item.student_name} className="h-14 w-14 rounded-full border-2 border-[#20d6a0]/50 object-cover"/> : null}<div><h3 className="rsa-testimonial-name font-bold text-white">{item.student_name}</h3><p className="rsa-testimonial-meta text-xs text-slate-400">{item.course_name || "Aluno Redações S.A."}</p>{item.score_label ? <p className="mt-1 text-sm font-bold text-[#69f0c4]">{item.score_label}</p> : null}</div></div><p className="rsa-testimonial-quote mt-5 text-sm leading-7 text-slate-300">“{item.feedback}”</p></article>)}</div></div></section> : null}
      <footer className="border-t border-white/10 px-6 py-8 text-center text-xs text-slate-400">© {new Date().getFullYear()} {config.footer_text||"Redações S.A. • Educação e preparação."}</footer>
    </main>
  );
}
export async function generateMetadata():Promise<Metadata>{const {design}=await getPublicDesign();const config=design.redacao;if(!config.home)return {};const home=normalizeHome(config.home,"redacao",config);return {title:home.metadata.title,description:home.metadata.description};}
