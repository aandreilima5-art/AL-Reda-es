import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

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

  return (
    <main className="min-h-screen bg-[#f5f6f1] text-[#20382d]">
      <header className="border-b border-[#e1e7df] bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-5">
          <Link href="/" className="flex items-center gap-3">
            <img src="/logo-redacoes.svg" alt="Redações S.A." className="h-10 w-10 rounded-full object-contain ring-1 ring-white/20" />
            <span className="text-sm font-semibold tracking-tight text-[#174638]">Painel administrativo</span>
          </Link>
          <span className="text-sm text-[#68756d]">{displayName}</span>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-6 py-12">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#668173]">Visão geral</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#173f33]">Olá, {displayName}.</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-[#68756d]">
          Este é o espaço de gestão da plataforma. A partir daqui você poderá organizar cursos,
          instrutores, alunos, matrículas, redações e planos.
        </p>

        <section className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[
            { title: "Gestão de mentoria", description: "Criar planos, matricular alunos e atribuir mentores.", href: "/admin/mentoria" },
            { title: "Cursos", description: "Criar cursos, editar informações, capas e controlar publicação.", href: "/admin/cursos" },
            { title: "Identidade visual", description: "Personalizar o fundo geral da plataforma.", href: "/admin/visual" },
            { title: "Depoimentos de alunos", description: "Adicionar fotos, feedbacks e notas para a página inicial e login.", href: "/admin/depoimentos" },
            { title: "Matrículas", description: "Vincular alunos aos cursos e gerenciar acessos.", href: "/admin/matriculas" },
            { title: "Instrutores", description: "Cadastrar permissões e associar instrutores aos cursos.", href: "/admin/instrutores" },
            { title: "Corretores", description: "Gerenciar disponibilidade, especialidades e remuneração.", href: "/admin/corretores" },
            { title: "Alunos", description: "Consultar contas e acompanhar a situação dos alunos.", href: "/admin/alunos" },
            { title: "Redefinir senhas", description: "Atualizar a senha de acesso de um aluno quando necessário.", href: "/admin/senhas" },
            { title: "Temas e avisos", description: "Publicar o tema semanal e comunicados para os alunos.", href: "/admin/conteudo" },
            { title: "Créditos", description: "Conceder créditos, ajustar saldos e consultar o extrato.", href: "/admin/creditos" },
            { title: "Planos e pacotes", description: "Criar ofertas, editar preços, definir créditos e ativar ou desativar planos.", href: "/admin/planos" },
            { title: "Redações", description: "Acompanhar envios, correções e distribuição.", href: "/admin/redacoes" },
            { title: "Pagamentos PIX", description: "Conferir comprovantes, aprovar ou recusar solicitações.", href: "/admin/pagamentos" },
            { title: "Configurar PIX", description: "Definir a chave e os dados para recebimento.", href: "/admin/pix" }
          ].map((item) => (
            <Link key={item.title} href={item.href} className="group rounded-2xl border border-[#e1e7df] bg-white p-6 transition hover:-translate-y-0.5 hover:border-[#a9bdb0] hover:shadow-sm">
              <h2 className="text-base font-semibold text-[#174638]">{item.title}</h2>
              <p className="mt-2 text-sm leading-6 text-[#68756d]">{item.description}</p>
              <span className="mt-5 inline-flex text-sm font-semibold text-[#477763] group-hover:text-[#174638]">Acessar seção →</span>
            </Link>
          ))}
        </section>
      </div>
    </main>
  );
}
