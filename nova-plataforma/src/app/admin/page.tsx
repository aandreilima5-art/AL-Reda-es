import {createSupabaseAdminClient} from "@/lib/supabase/admin";
import {chartPanel} from "@/components/analytics/performance";
import {BrandImage} from "@/components/design-provider";
import {APPLICATION_BRANDS} from "@/lib/application-brand";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getRequestUser } from "@/lib/supabase/server";
import {getWorkspaceContext} from "@/lib/workspace-context";
import AccountMenu from "@/components/account-menu";

export default async function AdminDashboardPage() {
  const user=await getRequestUser();

  if (!user) redirect("/login");

  const access=await getWorkspaceContext(user.id);
  if(!access.hasProfile||access.role!=="admin")redirect("/");
  const db=createSupabaseAdminClient();
  const totals=await Promise.all([db.from("profiles").select("id",{head:true,count:"exact"}).eq("role","student"),db.from("qb_questions").select("id",{head:true,count:"exact"}).eq("status","published"),db.from("simulado_auto_submissions").select("id",{head:true,count:"exact"}),db.from("essay_corrections").select("id",{head:true,count:"exact"}).eq("status","completed")]);
  const displayName=access.name?.trim()||"Administrador";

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
        { title: "Cores e contraste", description: "Personalize as cores globais dos modos claro e escuro.", href: "/admin/visual", icon: "◐", accent: "violet" },
        { title: "Personalização e configurações", description: "Edite monogramas, capas públicas, banners, textos e outras configurações.", href: "/admin/personalizacao", icon: "⚙", accent: "violet" },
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
        { title: "Banco de questões", description: "Cadastre, importe, revise e publique questões, provas e simulados.", href: "/admin/questoes", icon: "▧", accent: "blue" },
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
      <header className="relative z-[9990] border-b border-white/[.08] bg-[#0b2033]/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-4 sm:px-8">
          <Link href="/admin" className="flex items-center gap-3">
            <BrandImage brand="mentoria" alt={APPLICATION_BRANDS.mentoria.name} className="h-10 w-10 rounded-xl object-contain ring-1 ring-white/10" />
            <div>
              <span className="block rsa-brand text-sm font-bold tracking-tight">{APPLICATION_BRANDS.mentoria.name}</span>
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
        <section data-rsa-page-title="group" className="rsa-work-panel rounded-2xl border p-6 sm:p-8">
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Olá, {displayName}.</h1>
          <p className="mt-2 text-sm">Central administrativa da Mentoria S.A.</p>
        </section>
        <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">{["Perfis de alunos","Questões publicadas","Conferências de gabarito","Redações corrigidas"].map((label,i)=><div key={label} className={chartPanel}><p className="text-xs text-[var(--rsa-muted)]">{label}</p><strong className="mt-2 block text-2xl tabular-nums">{totals[i].error?"—":(totals[i].count??0).toLocaleString("pt-BR")}</strong></div>)}</div>
        <div className="mt-10 space-y-10">
          {groups.map((group) => (
            <section key={group.title}>
              <div className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  
                  <h2 className="mt-1 text-xl font-bold tracking-tight rsa-brand sm:text-2xl">{group.title}</h2>
                </div>
                <p className="max-w-xl text-xs leading-5 text-slate-400">{group.description}</p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {group.items.map((item) => (
                  <Link key={item.title} href={item.href} prefetch={false} className="rsa-admin-card group flex min-h-[130px] flex-col rounded-xl border p-4 transition hover:border-[var(--rsa-action)]">
                    <div className="rsa-admin-icon mb-3 flex size-9 items-center justify-center rounded-lg text-lg font-semibold">{item.icon}</div>
                    <h3 className="text-sm font-bold rsa-brand">{item.title}</h3>
                    <p className="mt-2 flex-1 text-xs leading-5 text-slate-400">{item.description}</p>
                    <span className="mt-4 inline-flex items-center gap-2 text-xs font-bold text-[var(--rsa-link)]">Acessar seção <span className="transition group-hover:translate-x-1">→</span></span>
                  </Link>
                ))}
              </div>
            </section>
          ))}
        </div>
        <footer className="mt-12 border-t border-white/[.08] pt-5 text-center text-[11px] text-slate-500">Mentoria S.A. · Ambiente de administração</footer>
      </div>
    </main>
  );
}
