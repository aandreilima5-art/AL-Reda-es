import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import AccountMenu from "@/components/account-menu";

export default async function AdminDashboardPage() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("full_name, role")
    .eq("id", user.id)
    .single();

  if (error || profile?.role !== "admin") redirect("/");

  const displayName = profile.full_name?.trim() || "Administrador";

  const groups = [
    {
      eyebrow: "01 · Operação acadêmica",
      title: "Cursos e pessoas",
      description: "Organize a estrutura de ensino e gerencie quem participa de cada curso.",
      items: [
        { title: "Cursos", description: "Crie cursos, personalize capas e organize aulas e materiais.", href: "/admin/cursos", icon: "▤", accent: "mint" },
        { title: "Matrículas", description: "Vincule alunos aos cursos e controle os acessos.", href: "/admin/matriculas", icon: "⇄", accent: "blue" },
        { title: "Instrutores", description: "Gerencie permissões e associe instrutores aos cursos.", href: "/admin/instrutores", icon: "◎", accent: "violet" },
        { title: "Alunos", description: "Consulte apenas usuários que já foram ativados como alunos.", href: "/admin/alunos", icon: "♧", accent: "blue" },
        { title: "Contas criadas", description: "Consulte pessoas que criaram uma conta, mas ainda não compraram.", href: "/admin/contas", icon: "◎", accent: "violet" }
      ]
    },
    {
      eyebrow: "02 · Conteúdo e comunicação",
      title: "O que os alunos veem",
      description: "Mantenha a plataforma atualizada e fortaleça a experiência dos estudantes.",
      items: [
        { title: "Temas e avisos", description: "Publique temas semanais e comunicados para as turmas.", href: "/admin/conteudo", icon: "✦", accent: "mint" },
        { title: "Central de atendimento", description: "Setores, responsáveis, solicitações e registros do WhatsApp.", href: "/admin/atendimento", icon: "◎", accent: "mint" },
        { title: "Notificações", description: "Configure e-mails, avisos internos e consulte o histórico de envios.", href: "/admin/notificacoes", icon: "♧", accent: "blue" },
        { title: "Depoimentos", description: "Gerencie fotos, avaliações e feedbacks exibidos no site.", href: "/admin/depoimentos", icon: "❝", accent: "violet" },
        { title: "Nossa equipe", description: "Edite perfis, fotos, atribuições, trajetórias e a ordem de exibição na página Sobre nós.", href: "/admin/equipe", icon: "♙", accent: "mint" },
      ]
    },
    {
      eyebrow: "03 · Serviços",
      title: "Redação, simulados e mentoria",
      description: "Acompanhe a operação de correção de redações, análise de simulados e mentoria.",
      items: [
        { title: "Gestão de mentoria", description: "Crie planos, matricule alunos e atribua mentores.", href: "/admin/mentoria", icon: "✧", accent: "violet" },
        { title: "Acessos de professores", description: "Habilite ou remova a função de professor particular das contas cadastradas.", href: "/admin/professores/acessos", icon: "▣", accent: "violet" },
        { title: "Disciplinas dos professores", description: "Gerencie o catálogo de matérias e os vínculos de cada professor.", href: "/admin/professores/disciplinas", icon: "▣", accent: "violet" },
        { title: "Gestão de monitores", description: "Habilite monitores interativos, atribua disciplinas e edite a agenda semanal.", href: "/admin/monitores", icon: "◷", accent: "mint" },
        { title: "Monitores de simulados", description: "Promova monitores e gerencie a equipe de acompanhamento.", href: "/admin/acompanhamento", icon: "◷", accent: "mint" },
        { title: "Redações", description: "Acompanhe envios, correções e distribuição.", href: "/admin/redacoes", icon: "✎", accent: "mint" },
        { title: "Modelos de correção", description: "Configure ENEM, SSA/UPE, OCP e critérios próprios para cada banca.", href: "/admin/modelos-correcao", icon: "▤", accent: "violet" },
        { title: "Banco de Temas e Eixos", description: "Cadastre temas, organize eixos e mantenha um acervo de propostas.", href: "/admin/temas", icon: "▤", accent: "violet" },
        { title: "Turmas", description: "Crie turmas por curso e associe alunos às matrículas.", href: "/admin/turmas", icon: "▦", accent: "blue" },
        { title: "Inteligência Pedagógica", description: "Analise notas, competências, regressões e dificuldades por tema e eixo.", href: "/admin/inteligencia-pedagogica", icon: "◫", accent: "blue" },
        { title: "Corretores", description: "Gerencie disponibilidade, especialidades e remuneração.", href: "/admin/corretores", icon: "✓", accent: "blue" }
      ]
    },
    {
      eyebrow: "04 · Gestão financeira",
      title: "Planos e recebimentos",
      description: "Configure ofertas, acompanhe pagamentos e administre os créditos.",
      items: [
        { title: "Central financeira", description: "Acesso por PIN, caixa, folha de pagamentos e distribuição de resultados.", href: "/admin/financeiro", icon: "🔒", accent: "mint" },
        { title: "Planos e pacotes", description: "Defina preços, créditos, modalidades e publicação das ofertas.", href: "/admin/planos", icon: "▱", accent: "mint" },
        { title: "Cupons e bolsas", description: "Crie descontos promocionais e bolsas integrais de até 100%.", href: "/admin/cupons", icon: "%", accent: "violet" },
        
        { title: "Compras", description: "Consulte todos os pedidos, pagamentos por cartão e PIX, status e eventos do Asaas.", href: "/admin/compras", icon: "▣", accent: "mint" },
        { title: "PIX · Configuração e pagamentos", description: "Atualize os dados de recebimento e analise comprovantes em um só lugar.", href: "/admin/pix", icon: "⌁", accent: "violet" },
        { title: "Créditos", description: "Conceda créditos, ajuste saldos e consulte extratos.", href: "/admin/creditos", icon: "◉", accent: "blue" },
        { title: "Remuneração da equipe", description: "Consulte valores a pagar por contribuinte, histórico e registre pagamentos realizados.", href: "/admin/remuneracao", icon: "R$", accent: "mint" }
      ]
    },
    {
      eyebrow: "05 · Segurança",
      title: "Acesso e suporte",
      description: "Resolva necessidades de acesso às contas dos estudantes.",
      items: [
        { title: "Administradores", description: "Conceda acesso administrativo a qualquer conta cadastrada e consulte a equipe.", href: "/admin/administradores", icon: "♙", accent: "mint" },
        { title: "Redefinir senhas", description: "Atualize a senha de acesso de um aluno quando necessário.", href: "/admin/senhas", icon: "⌑", accent: "violet" }
      ]
    }
  ];

  return (
    <main className="min-h-screen bg-[#071827] text-slate-100">
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -left-40 top-20 h-96 w-96 rounded-full bg-[#20d6a0]/[.08] blur-[110px]" />
        <div className="absolute -right-40 top-0 h-[32rem] w-[32rem] rounded-full bg-[#8b70c7]/[.10] blur-[130px]" />
      </div>
      <header className="relative z-[9990] border-b border-white/[.08] bg-[#0b2033]/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-4 sm:px-8">
          <Link href="/" className="flex items-center gap-3">
            <img src="/logo-redacoes.svg" alt="Redações S.A." className="h-10 w-10 rounded-xl object-contain ring-1 ring-white/10" />
            <div>
              <span className="block text-sm font-bold tracking-tight text-white">Redações S.A.</span>
              <span className="block text-[10px] font-semibold uppercase tracking-[.18em] text-[#69f0c4]">Central administrativa</span>
            </div>
          </Link>
          <div className="flex items-center gap-3">
            <span className="hidden text-xs text-slate-400 sm:inline">Sessão administrativa</span>
            <AccountMenu compact label={displayName.split(/\s+/)[0]} fullName={displayName} email={user.email || ""} />
          </div>
        </div>
      </header>

      <div className="relative mx-auto max-w-7xl px-5 py-8 sm:px-8 sm:py-12">
        <section className="relative overflow-hidden rounded-[2rem] border border-white/10 bg-gradient-to-br from-[#12344c] via-[#102a42] to-[#282343] p-6 shadow-[0_25px_80px_rgba(0,0,0,.25)] sm:p-9">
          <div className="pointer-events-none absolute -right-12 -top-28 h-80 w-80 rounded-full bg-[#20d6a0]/15 blur-3xl" />
          <div className="pointer-events-none absolute bottom-[-8rem] right-1/3 h-72 w-72 rounded-full bg-[#a78bfa]/15 blur-3xl" />
          <div className="relative">
            <p className="text-[10px] font-bold uppercase tracking-[.25em] text-[#69f0c4]">Visão geral · Administração</p>
            <h1 className="mt-3 text-3xl font-black tracking-tight text-white sm:text-4xl">Olá, {displayName}.</h1>
            <p className="mt-3 max-w-2xl text-sm leading-7 text-slate-300">Tudo o que você precisa para administrar a Redações S.A., organizado por área de trabalho.</p>
            <div className="mt-6 flex flex-wrap gap-2">
              <span className="rounded-full border border-white/10 bg-white/[.06] px-3 py-2 text-xs font-medium text-slate-200">✦ Gestão acadêmica</span>
              <span className="rounded-full border border-white/10 bg-white/[.06] px-3 py-2 text-xs font-medium text-slate-200">◈ Comunicação</span>
              <span className="rounded-full border border-white/10 bg-white/[.06] px-3 py-2 text-xs font-medium text-slate-200">▱ Financeiro</span>
            </div>
          </div>
        </section>

        <div className="mt-10 space-y-10">
          {groups.map((group) => (
            <section key={group.title}>
              <div className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[.22em] text-[#69f0c4]">{group.eyebrow}</p>
                  <h2 className="mt-1 text-xl font-bold tracking-tight text-white sm:text-2xl">{group.title}</h2>
                </div>
                <p className="max-w-xl text-xs leading-5 text-slate-400">{group.description}</p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {group.items.map((item) => (
                  <Link key={item.title} href={item.href} className="group relative flex min-h-[170px] flex-col overflow-hidden rounded-2xl border border-white/[.09] bg-[#10283d]/90 p-5 transition duration-200 hover:-translate-y-1 hover:border-[#20d6a0]/35 hover:bg-[#15334b] hover:shadow-[0_16px_40px_rgba(0,0,0,.22)]">
                    <div className={`mb-5 flex h-11 w-11 items-center justify-center rounded-xl border text-xl font-bold transition group-hover:scale-105 ${item.accent === "mint" ? "border-[#20d6a0]/20 bg-[#20d6a0]/10 text-[#69f0c4]" : item.accent === "violet" ? "border-[#a78bfa]/20 bg-[#a78bfa]/10 text-[#c4b5fd]" : "border-sky-300/20 bg-sky-300/10 text-sky-200"}`}>{item.icon}</div>
                    <h3 className="text-sm font-bold text-white">{item.title}</h3>
                    <p className="mt-2 flex-1 text-xs leading-5 text-slate-400">{item.description}</p>
                    <span className="mt-4 inline-flex items-center gap-2 text-xs font-bold text-[#8af5d2]">Acessar seção <span className="transition group-hover:translate-x-1">→</span></span>
                    <div className="pointer-events-none absolute -bottom-10 -right-8 h-24 w-24 rounded-full bg-[#20d6a0]/[.04] blur-2xl transition group-hover:bg-[#20d6a0]/10" />
                  </Link>
                ))}
              </div>
            </section>
          ))}
        </div>
        <footer className="mt-12 border-t border-white/[.08] pt-5 text-center text-[11px] text-slate-500">Redações S.A. · Ambiente de administração</footer>
      </div>
    </main>
  );
}
