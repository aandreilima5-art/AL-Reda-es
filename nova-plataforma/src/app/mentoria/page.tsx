import {getPublicTestimonials} from "@/lib/public-content";
import {HomeFrame,HomeContent} from "@/components/home-composer";
import {normalizeHome} from "@/lib/home-layout";
import type {Metadata} from "next";
import {getPublicDesign} from "@/lib/platform-design-server";
import {heroDefaults,safeHref} from "@/lib/platform-design";
import PublicBanners from "@/components/public-banners";
import Link from "next/link";
import MarketingNav from "@/components/marketing-nav";

const steps = [
  ["Diagnóstico", "Entenda seu momento, seus objetivos e os pontos que precisam de atenção."],
  ["Planejamento", "Organize uma rotina realista, com prioridades, metas e acompanhamento."],
  ["Acompanhamento", "Revise o progresso, ajuste estratégias e mantenha constância até a prova."],
];

export default async function MentoriaPage() {
  const [{design,banners},reviews]=await Promise.all([getPublicDesign(),getPublicTestimonials()]);const config=design.mentoria,hero={...heroDefaults.mentoria,...config};
  if(config.home){const home=normalizeHome(config.home,"mentoria",config);return <main className="rsa-marketing-page min-h-screen"><HomeFrame layout={home}><MarketingNav active="mentoria" home={home}/><HomeContent layout={home} brand="mentoria" banners={banners} reviews={reviews}/></HomeFrame></main>;}
  return (
    <main className="rsa-marketing-page rsa-mentoria-page min-h-screen overflow-hidden bg-[#0b2238] text-white">
      <MarketingNav active="mentoria" />
      <PublicBanners brand="mentoria" banners={banners} placement="top"/>
      <section className="rsa-public-hero relative isolate border-b">
        <div className="pointer-events-none absolute inset-0 -z-10 opacity-[.13]" style={{backgroundImage:"linear-gradient(rgba(255,255,255,.35) 1px,transparent 1px)",backgroundSize:"100% 42px"}} />
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-6 py-20 md:grid-cols-[1.05fr_.95fr] md:py-28">
          <div><span className="rsa-public-kicker inline-flex rounded-full border px-4 py-2 text-xs font-bold uppercase tracking-[.16em] text-[#c4b5fd]">{hero.hero_kicker}</span><h1 className="mt-7 max-w-2xl text-5xl font-black leading-[1.04] tracking-tight sm:text-6xl lg:text-7xl">{config.hero_title||<>Você não precisa estudar <span className="text-[#c4b5fd]">sem direção.</span></>}</h1><p className="mt-6 max-w-xl text-lg leading-8 text-slate-300">{hero.hero_body}</p><div className="mt-9 flex flex-wrap gap-3"><Link href={safeHref(hero.hero_cta_href)||"/cadastro"} className="rounded-full bg-[#a78bfa] px-7 py-4 font-bold text-[#1d1530] hover:bg-[#c4b5fd]">{hero.hero_cta} →</Link><Link href="/" className="rsa-public-secondary rounded-full border px-7 py-4 font-semibold text-white hover:bg-white/10">Voltar para redação</Link></div></div>
          <div className="relative mx-auto w-full max-w-lg"><div className="absolute -inset-8 rounded-full bg-[#a78bfa]/20 blur-3xl" /><div className="rsa-hero-preview relative rounded-3xl border border-white/15 bg-[#101f36]/90 p-7 shadow-2xl sm:p-9"><div className="flex items-center justify-between"><p className="text-xs font-bold uppercase tracking-[.18em] text-[#c4b5fd]">Seu plano de evolução</p><span className="rounded-full bg-emerald-400/15 px-3 py-1 text-xs font-bold text-emerald-300">Personalizado</span></div><h2 className="mt-5 text-2xl font-bold">Uma etapa de cada vez.</h2><div className="mt-7 space-y-5">{["Definir objetivo e prova","Organizar ciclo de estudos","Acompanhar metas semanais","Revisar resultados"].map((item,i)=><div key={item} className="flex items-center gap-4"><span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-black ${i===0?"bg-[#a78bfa] text-[#1d1530]":"border border-white/15 bg-white/5 text-slate-300"}`}>{i+1}</span><span className="text-sm font-medium text-slate-200">{item}</span><span className="ml-auto h-2 w-2 rounded-full bg-[#a78bfa]" /></div>)}</div><div className="mt-8 rounded-2xl border border-[#a78bfa]/20 bg-[#a78bfa]/10 p-4"><p className="text-xs font-semibold uppercase tracking-wider text-[#c4b5fd]">O foco</p><p className="mt-2 text-sm leading-6 text-slate-200">Clareza sobre o que fazer, por que fazer e como acompanhar sua evolução.</p></div></div></div>
        </div>
      </section>
      <PublicBanners brand="mentoria" banners={banners} placement="below_hero"/>
      {config.show_features!==false&&<section className="mx-auto max-w-7xl px-6 py-16 md:py-20"><p className="text-xs font-bold uppercase tracking-[.2em] text-[#c4b5fd]">Como funciona</p><h2 className="mt-3 text-3xl font-bold sm:text-4xl">Estratégia que acompanha sua realidade.</h2><div className="mt-9 grid gap-4 md:grid-cols-3">{steps.map(([title,body],i)=><article key={title} className="rounded-2xl border border-white/10 bg-white/[.045] p-6"><span className="text-sm font-black text-[#c4b5fd]">0{i+1}</span><h3 className="mt-4 text-xl font-bold">{title}</h3><p className="mt-2 text-sm leading-6 text-slate-300">{body}</p></article>)}</div><div className="mt-12 rounded-3xl border border-[#20d6a0]/20 bg-gradient-to-r from-[#123d4c]/80 to-[#30264d]/80 p-8"><h2 className="text-2xl font-bold">Sua preparação merece um plano.</h2><p className="mt-3 max-w-2xl leading-7 text-slate-300">Esta é a primeira versão da área de mentoria. Os formatos, planos e agendamentos poderão ser configurados na próxima etapa.</p><Link href="/cadastro" className="mt-6 inline-flex rounded-full bg-[#20d6a0] px-6 py-3 font-bold text-[#06283a] hover:bg-[#49e8b9]">Criar minha conta →</Link></div></section>}
      <footer className="border-t border-white/10 px-6 py-8 text-center text-xs text-slate-400">© {new Date().getFullYear()} {config.footer_text||"Mentoria S.A. • Mentoria e preparação."}</footer>
    </main>
  );
}
export async function generateMetadata():Promise<Metadata>{const {design}=await getPublicDesign();const config=design.mentoria;if(!config.home)return {};const home=normalizeHome(config.home,"mentoria",config);return {title:home.metadata.title,description:home.metadata.description};}
