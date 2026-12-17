import { createSupabaseServerClient } from "@/lib/supabase/server";
import PlatformSidebarClient from "@/components/platform-sidebar-client";

type NavItem = { label: string; href: string; icon: string };
type NavGroup = { title: string; items: NavItem[] };

export default async function PlatformSidebar({ children }: { children: React.ReactNode }) {
  const supabase = await createSupabaseServerClient();
  // Middleware already validates/refreshes the auth token with getUser() on every page request.
  // The sidebar only needs the local session identity to build navigation, so avoid a second auth network round-trip.
  const { data: { session } } = await supabase.auth.getSession();
  const user = session?.user ?? null;

  if (!user) {
    const groups: NavGroup[] = [{ title: "Navegação", items: [
      { label: "Início", href: "/", icon: "⌂" },
      { label: "Mentoria", href: "/mentoria", icon: "✧" },
      { label: "Planos", href: "/planos", icon: "◉" },
      { label: "Entrar", href: "/login", icon: "→" },
      { label: "Criar conta", href: "/cadastro", icon: "+" }
    ]}];
    return <PlatformSidebarClient name="Visitante" role="guest" groups={groups}>{children}</PlatformSidebarClient>;
  }

  // Profile and secondary-role permissions are independent: fetch them together to avoid a serial network waterfall.
  const [{ data: profile }, { data: corrector }, { data: monitor }, { data: instructor }, { data: privateTeacher }] = await Promise.all([
    supabase.from("profiles").select("full_name,role").eq("id", user.id).maybeSingle(),
    supabase.from("corrector_profiles").select("is_enabled").eq("profile_id", user.id).maybeSingle(),
    supabase.from("accompaniment_monitor_profiles").select("is_enabled").eq("profile_id", user.id).maybeSingle(),
    supabase.from("course_instructors").select("course_id").eq("instructor_id", user.id).eq("active", true).limit(1)
  ]);
  const role = profile?.role || "student";
  const name = profile?.full_name?.trim() || user.email?.split("@")[0] || "Minha conta";

  let groups: NavGroup[];
  if (role === "admin") {
    groups = [
      { title: "Visão geral", items: [{ label: "Painel", href: "/admin", icon: "⌂" }] },
      { title: "Ensino", items: [
        { label: "Cursos", href: "/admin/cursos", icon: "▤" },
        { label: "Matrículas", href: "/admin/matriculas", icon: "⇄" },
        { label: "Instrutores", href: "/admin/instrutores", icon: "◎" },
        { label: "Acessos de professores", href: "/admin/professores/acessos", icon: "⇧" },
        { label: "Disciplinas dos professores", href: "/admin/professores/disciplinas", icon: "▦" },
        { label: "Alunos", href: "/admin/alunos", icon: "♧" },
        { label: "Conteúdo e avisos", href: "/admin/conteudo", icon: "✦" },
        { label: "Nossa equipe", href: "/admin/equipe", icon: "♙" }
      ]},
      { title: "Operação", items: [
        { label: "Redações", href: "/admin/redacoes", icon: "✎" },
        { label: "Corretores", href: "/admin/corretores", icon: "✓" },
        { label: "Monitoria", href: "/admin/monitoria", icon: "◷" },
        { label: "Acompanhamento", href: "/admin/acompanhamento", icon: "▣" },
        { label: "Mentoria", href: "/admin/mentoria", icon: "✧" }
      ]},
      { title: "Financeiro e gestão", items: [
        { label: "Planos", href: "/admin/planos", icon: "▱" },
        { label: "Pagamentos", href: "/admin/pagamentos", icon: "$" },
        { label: "Compras", href: "/admin/compras", icon: "▣" },
        { label: "Créditos", href: "/admin/creditos", icon: "◉" },
        { label: "Notificações", href: "/admin/notificacoes", icon: "♧" }
      ]}
    ];
  } else if (role === "student") {
    groups = [{ title: "Meu espaço", items: [
      { label: "Início e meus cursos", href: "/student", icon: "⌂" },
      { label: "Minhas redações", href: "/student/redacoes", icon: "✎" },
      { label: "Aulas particulares", href: "/student/aulas", icon: "▤" },
      { label: "Monitoria de redação", href: "/student/monitoria", icon: "◷" },
      { label: "Acompanhamento de simulados", href: "/student/acompanhamento", icon: "▣" },
      { label: "Mentoria", href: "/student/mentoria", icon: "✧" },
      { label: "Notificações", href: "/student/notificacoes", icon: "♧" },
      { label: "Planos e créditos", href: "/planos", icon: "◉" }
    ]}];
    const secondaryItems: NavItem[] = [
      ...(corrector?.is_enabled ? [{ label: "Correção de redações", href: "/corrector", icon: "✎" }] : []),
      ...(monitor?.is_enabled ? [{ label: "Monitoria de simulados", href: "/acompanhamento-monitor", icon: "◷" }] : []),
      ...(instructor?.length ? [{ label: "Meus cursos como instrutor", href: "/instructor", icon: "▤" }] : []),\n      ...(privateTeacher?.is_enabled ? [{ label: "Aulas particulares como professor", href: "/professor", icon: "◎" }] : [])
    ];
    if (secondaryItems.length) groups.push({ title: "Outros ambientes", items: secondaryItems });
  } else {
    groups = [{ title: "Meu ambiente", items: [
      { label: "Painel inicial", href: role === "corrector" ? "/corrector" : role === "instructor" ? "/instructor" : role === "mentor" ? "/mentor" : "/profissional", icon: "⌂" },
      ...(corrector?.is_enabled ? [{ label: "Correção de redações", href: "/corrector", icon: "✎" }] : []),
      ...(monitor?.is_enabled ? [{ label: "Monitoria de simulados", href: "/acompanhamento-monitor", icon: "◷" }] : []),
      ...(instructor?.length ? [{ label: "Meus cursos", href: "/instructor", icon: "▤" }] : []),\n      ...(privateTeacher?.is_enabled ? [{ label: "Aulas particulares", href: "/professor", icon: "◎" }] : []),
      ...(role === "mentor" ? [{ label: "Agenda", href: "/mentor/agenda", icon: "▦" }] : [])
    ]}];
  }

  return <PlatformSidebarClient name={name} role={role} groups={groups}>{children}</PlatformSidebarClient>;
}
