import { createSupabaseServerClient } from "@/lib/supabase/server";
import PlatformSidebarClient from "@/components/platform-sidebar-client";

type NavItem = { label: string; href: string; icon: string };
type NavGroup = { title: string; items: NavItem[] };

export default async function PlatformSidebar({ children }: { children: React.ReactNode }) {
  const supabase = await createSupabaseServerClient();

  // The middleware validates the request session. Reuse the local session here
  // instead of making a second auth network request for the global sidebar.
  const { data: { session } } = await supabase.auth.getSession();
  const user = session?.user ?? null;

  if (!user) {
    const groups: NavGroup[] = [{
      title: "Navegação",
      items: [
        { label: "Início", href: "/", icon: "⌂" },
        { label: "Mentoria", href: "/mentoria", icon: "✧" },
        { label: "Planos", href: "/planos", icon: "◉" },
        { label: "Entrar", href: "/login", icon: "→" },
        { label: "Criar conta", href: "/cadastro", icon: "+" }
      ]
    }];
    return <PlatformSidebarClient name="Visitante" role="guest" groups={groups}>{children}</PlatformSidebarClient>;
  }

  // Fetch profile and all optional permissions concurrently: no serial request waterfall.
  const [
    { data: profile },
    { data: corrector },
    { data: monitor },
    { data: instructor },
    { data: privateTeacher },
    { data: mentorAccess },
    { data: mentorshipAccessRows },
    { data: mentorshipCreditRows },
    { data: interactiveMonitor },
    { data: supportAccess },
    {count:unreadNotifications}
  ] = await Promise.all([
    supabase.from("profiles").select("full_name,role").eq("id", user.id).maybeSingle(),
    supabase.from("corrector_profiles").select("is_enabled").eq("profile_id", user.id).maybeSingle(),
    supabase.from("accompaniment_monitor_profiles").select("is_enabled").eq("profile_id", user.id).maybeSingle(),
    supabase.from("course_instructors").select("course_id").eq("instructor_id", user.id).eq("active", true).limit(1),
    supabase.from("private_teacher_profiles").select("is_enabled").eq("profile_id", user.id).maybeSingle(),
    supabase.from("mentor_profiles").select("is_enabled").eq("profile_id", user.id).maybeSingle(),
    supabase.from("mentorship_enrollments").select("id").eq("student_id", user.id).limit(1),
    supabase.from("mentorship_credit_transactions").select("amount_delta").eq("student_id", user.id),
    supabase.from("interactive_monitor_profiles").select("is_enabled").eq("profile_id",user.id).maybeSingle(),
    supabase.from("support_agent_departments").select("department").eq("profile_id",user.id).limit(1),
    supabase.from("user_notifications").select("id",{count:"exact",head:true}).eq("user_id",user.id).eq("in_app_visible",true).is("read_at",null)
  ]);

  const role = profile?.role || "student";
  const name = profile?.full_name?.trim() || user.email?.split("@")[0] || "Minha conta";
  const correctorEnabled = corrector?.is_enabled === true;
  const monitorEnabled = monitor?.is_enabled === true;
  const interactiveMonitorEnabled = interactiveMonitor?.is_enabled === true;
  const instructorEnabled = (instructor?.length ?? 0) > 0;
  const privateTeacherEnabled = privateTeacher?.is_enabled === true;
  const mentorEnabled = mentorAccess?.is_enabled === true;
  const questionStaff = correctorEnabled || monitorEnabled || interactiveMonitorEnabled || instructorEnabled || privateTeacherEnabled || mentorEnabled;
  const mentorshipCreditBalance = (mentorshipCreditRows || []).reduce((sum, row) => sum + Number(row.amount_delta || 0), 0);
  // A student gains access after the first mentorship purchase and keeps it even after spending all credits.
  const studentHasMentorshipAccess = (mentorshipAccessRows || []).length > 0 || mentorshipCreditBalance > 0;

  let groups: NavGroup[];
  if (role === "admin") {
    groups = [
      { title: "Visão geral", items: [{ label: "Painel", href: "/admin", icon: "⌂" }] },
      { title: "Ensino", items: [
        { label: "Cursos", href: "/admin/cursos", icon: "▤" },
        { label: "Banco de questões", href: "/admin/questoes", icon: "▧" },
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
        { label: "Gestão de monitores", href: "/admin/monitores", icon: "◷" },
        { label: "Central de dúvidas", href: "/admin/duvidas", icon: "?" },
        ...(interactiveMonitorEnabled ? [{ label: "Minha área do monitor", href: "/monitoria-interativa", icon: "◈" }] : []),
        { label: "Monitoria de redação", href: "/admin/monitoria", icon: "◷" },
        { label: "Acompanhamento", href: "/admin/acompanhamento", icon: "▣" },
        { label: "Mentoria", href: "/admin/mentoria", icon: "✧" }
      ]},
      { title: "Financeiro e gestão", items: [
        { label: "Central financeira", href: "/admin/financeiro", icon: "🔒" },
        { label: "Planos", href: "/admin/planos", icon: "▱" },
        { label: "Pagamentos", href: "/admin/pagamentos", icon: "$" },
        { label: "Compras", href: "/admin/compras", icon: "▣" },
        { label: "Créditos", href: "/admin/creditos", icon: "◉" },
        { label: "Notificações", href: "/admin/notificacoes", icon: "♧" },
        { label: "Central de atendimento", href: "/admin/atendimento", icon: "◎" }
      ]}
    ];
  } else if (role === "student") {
    groups = [{
      title: "Meu espaço",
      items: [
        { label: "Início e meus cursos", href: "/student", icon: "⌂" },
        { label: "Calendário", href: "/student/calendario", icon: "▦" },
        { label: "Minhas redações", href: "/student/redacoes", icon: "✎" },
        { label: "Banco de questões", href: "/student/questoes", icon: "▧" },
        { label: "Histórico", href: "/student/historico", icon: "◷" },
        { label: "Aulas particulares", href: "/student/aulas", icon: "▤" },
        { label: "Monitoria de redação", href: "/student/monitoria", icon: "◷" },
        { label: "Monitoria", href: "/student/monitoria-interativa", icon: "◈" },
        { label: "Minhas Dúvidas", href: "/student/duvidas", icon: "?" },
        { label: "Acompanhamento de simulados", href: "/student/acompanhamento", icon: "▣" },
        ...(studentHasMentorshipAccess ? [{ label: "Mentoria", href: "/student/mentoria", icon: "✧" }] : []),
        { label: unreadNotifications?`Notificações (${unreadNotifications})`:"Notificações", href: "/student/notificacoes", icon: "♧" },
        { label: "Mensagens", href: "/mensagens", icon: "✉" },
        { label: "Atendimento", href: "/atendimento", icon: "◎" },
        { label: "Planos e créditos", href: "/student/planos-creditos", icon: "◉" }
      ]
    }];
    const secondaryItems: NavItem[] = [
      ...(questionStaff ? [{ label: "Gerenciar questões", href: "/profissional/questoes", icon: "▧" }] : []),
      ...(correctorEnabled ? [{ label: "Correção de redações", href: "/corrector", icon: "✎" }] : []),
      ...(monitorEnabled ? [{ label: "Monitoria de simulados", href: "/acompanhamento-monitor", icon: "◷" }] : []),
      ...(interactiveMonitorEnabled ? [{ label: "Área do monitor", href: "/monitoria-interativa", icon: "◈" }] : []),
      ...(instructorEnabled ? [{ label: "Meus cursos como instrutor", href: "/instructor", icon: "▤" }] : []),
      ...(privateTeacherEnabled ? [{ label: "Aulas particulares como professor", href: "/professor", icon: "◎" }] : []),
      ...(mentorEnabled ? [{ label: "Ambiente de mentoria", href: "/mentor", icon: "✧" }] : [])
    ];
    if (secondaryItems.length) groups.push({ title: "Outros ambientes", items: secondaryItems });
  } else {
    groups = [{
      title: "Meu ambiente",
      items: [
        { label: "Painel inicial", href: interactiveMonitorEnabled ? "/profissional" : role === "corrector" ? "/corrector" : role === "instructor" ? "/instructor" : role === "mentor" ? "/mentor" : "/profissional", icon: "⌂" },
        ...(questionStaff ? [{ label: "Gerenciar questões", href: "/profissional/questoes", icon: "▧" }] : []),
      ...(correctorEnabled ? [{ label: "Correção de redações", href: "/corrector", icon: "✎" }] : []),
        ...(monitorEnabled ? [{ label: "Monitoria de simulados", href: "/acompanhamento-monitor", icon: "◷" }] : []),
      ...(interactiveMonitorEnabled ? [{ label: "Área do monitor", href: "/monitoria-interativa", icon: "◈" }] : []),
        ...(instructorEnabled ? [{ label: "Meus cursos", href: "/instructor", icon: "▤" }] : []),
        ...(privateTeacherEnabled ? [{ label: "Aulas particulares", href: "/professor", icon: "◎" }] : []),
        ...(mentorEnabled || role === "mentor" ? [{ label: "Mentoria", href: "/mentor", icon: "✧" }, { label: "Agenda", href: "/mentor/agenda", icon: "▦" }] : [])
      ]
    }];
  }

  if(role!=="student")groups.push({title:"Comunicação",items:[
    {label:unreadNotifications?`Meus avisos (${unreadNotifications})`:"Meus avisos",href:"/notificacoes",icon:"♧"},
    {label:"Mensagens",href:"/mensagens",icon:"✉"}
  ]});
  if(role!=="admin"&&(supportAccess?.length||0)>0)groups.push({title:"Atendimento",items:[{label:"Fila de atendimento",href:"/atendimento/equipe",icon:"◎"}]});
  if(role!=="admin"&&role!=="student")groups.push({title:"Suporte",items:[{label:"Meus atendimentos",href:"/atendimento",icon:"◎"}]});
  return <PlatformSidebarClient name={name} role={role} groups={groups}>{children}</PlatformSidebarClient>;
}
