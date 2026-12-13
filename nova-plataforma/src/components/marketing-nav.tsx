import Link from "next/link";

export default function MarketingNav({ active }: { active: "redacao" | "mentoria" }) {
  return (
    <header className="sticky top-0 z-50 border-b border-white/10 bg-[#0b2238]/95 px-4 py-3 text-white backdrop-blur-xl">
      <nav className="mx-auto flex max-w-7xl items-center justify-between gap-4">
        <Link href="/" className="flex shrink-0 items-center gap-3">
          <img src="/logo-redacoes.svg" alt="Redações S.A." className="h-10 w-10 rounded-full object-contain" />
          <span className="hidden text-sm font-bold tracking-wide sm:block">REDAÇÕES S.A.</span>
        </Link>
        <div className="flex items-center gap-1 rounded-full border border-white/15 bg-[#071a2b] p-1">
          <Link href="/" className={`rounded-full px-4 py-2 text-sm font-semibold transition ${active === "redacao" ? "bg-[#20d6a0] text-[#06283a] shadow-lg" : "text-slate-300 hover:text-white"}`}>Redação</Link>
          <Link href="/mentoria" className={`rounded-full px-4 py-2 text-sm font-semibold transition ${active === "mentoria" ? "bg-[#a78bfa] text-[#17112b] shadow-lg" : "text-slate-300 hover:text-white"}`}>Mentoria</Link>
        </div>
        <div className="hidden items-center gap-5 text-sm text-slate-300 md:flex">
          <Link href="/planos" className="hover:text-white">Planos</Link>
          <Link href="/login" className="hover:text-white">Entrar</Link>
          <Link href="/cadastro" className="rounded-full bg-[#20d6a0] px-5 py-2.5 font-bold text-[#06283a] transition hover:bg-[#49e8b9]">Começar grátis <span aria-hidden="true">→</span></Link>
        </div>
        <Link href="/login" className="rounded-full border border-white/20 px-3 py-2 text-xs font-semibold text-white md:hidden">Entrar</Link>
      </nav>
    </header>
  );
}
