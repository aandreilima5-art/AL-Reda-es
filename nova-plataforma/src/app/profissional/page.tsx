import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getProfessionalAreas, type ProfessionalArea } from "@/components/professional-area-switcher";

const areas: Record<ProfessionalArea, { title: string; description: string; href: string; label: string }> = {
  redacao: { title: "Redação", description: "Correção de redações, fila de prioridade e monitoria.", href: "/corrector", label: "Entrar no ambiente" },
  mentoria: { title: "Mentoria", description: "Acompanhamento individual, planos de estudo e encontros.", href: "/mentor", label: "Entrar no ambiente" },
  cursos: { title: "Cursos", description: "Gestão dos cursos aos quais você foi associado como instrutor.", href: "/instructor", label: "Entrar no ambiente" },
  aulas: { title: "Aulas particulares", description: "Solicitações, convites, disponibilidade e aulas.", href: "/professor", label: "Entrar no ambiente" },
  monitoria: { title: "Monitoria", description: "Agenda semanal, monitorias interativas e perguntas dos alunos.", href: "/monitoria-interativa", label: "Entrar no ambiente" }
};

export default async function ProfessionalHome() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const available = await getProfessionalAreas(user.id);
  if (available.length === 0) redirect("/");
  if (available.length === 1) redirect(areas[available[0]].href);

  return <main className="min-h-screen bg-[#0b2238] px-5 py-12 text-white">
    <div className="mx-auto max-w-4xl">
      <p className="text-xs font-bold uppercase tracking-[.2em] text-[#45dfb5]">Redações S.A. · Área profissional</p>
      <h1 className="mt-3 text-3xl font-bold">Escolha seu ambiente de trabalho</h1>
      <p className="mt-2 text-sm text-slate-300">Você pode alternar entre suas funções usando o seletor no topo, sem sair da sua conta.</p>
      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        {available.map((key) => <Link key={key} href={areas[key].href} className="rounded-2xl border border-white/10 bg-white/[.06] p-6 transition hover:border-[#20d6a0]/60 hover:bg-white/[.09]">
          <h2 className="text-xl font-bold">{areas[key].title}</h2>
          <p className="mt-2 text-sm leading-6 text-slate-300">{areas[key].description}</p>
          <span className="mt-6 inline-flex rounded-full bg-[#20d6a0] px-5 py-2.5 text-sm font-bold text-[#06283a]">{areas[key].label} →</span>
        </Link>)}
      </div>
    </div>
  </main>;
}
