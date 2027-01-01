import { getRequestUser } from "@/lib/supabase/server";
import PlatformSidebarClient from "@/components/platform-sidebar-client";
import { getPartnerMember,requirePartner } from "@/lib/partnerships/server";
import { getWorkspaceContext } from "@/lib/workspace-context";
import {buildNavigation,workspaceHomes,type NavigationAccess} from "@/lib/platform-navigation";

export default async function PlatformSidebar({ children }: { children: React.ReactNode }) {
  const user=await getRequestUser();
  if(!user){
    const access:NavigationAccess={role:"guest",corrector:false,monitor:false,interactive:false,instructor:false,teacher:false,mentor:false,mentorship:false,support:false,unread:0};
    return <PlatformSidebarClient name="Visitante" role="guest" groups={buildNavigation(access)} homeAreas={workspaceHomes(access)}>{children}</PlatformSidebarClient>;
  }
  const membership=await getPartnerMember(user.id);
  if(membership){
    const name=user.user_metadata?.full_name||user.email?.split("@")[0]||"Minha conta";
    const student=membership.role==="student";
    const manager=membership.role==="manager";
    const items:import("@/lib/platform-navigation").NavGroup[]=[
      {id:"partner",title:"Meu ambiente",icon:"home",items:[{label:"Painel",href:"/parceria",icon:"home"}],direct:true},
      ...(student?[{id:"writing",title:"Minhas redações",icon:"write" as const,direct:true,items:[{label:"Minhas redações",href:"/parceria/redacoes",icon:"write" as const}]},{id:"video",title:"Monitoria de redação",icon:"calendar" as const,direct:true,items:[{label:"Monitoria de redação",href:"/parceria/monitoria",icon:"calendar" as const}]}]:[{id:"students",title:manager?"Alunos e turmas":"Minhas turmas",icon:"students" as const,direct:true,items:[{label:manager?"Alunos e turmas":"Minhas turmas",href:"/parceria/alunos",icon:"students" as const}]}])
    ];
    if(student)items.push({id:"credits",title:"Meus créditos",icon:"clipboard",direct:true,items:[{label:"Meus créditos",href:"/parceria/creditos",icon:"clipboard"}]});
    items.push({id:"performance",title:student?"Meu desempenho":"Desempenho e relatórios",icon:"chart",direct:true,items:[{label:student?"Meu desempenho":"Desempenho e relatórios",href:"/parceria/desempenho",icon:"chart"}]});
    if(manager){const ctx=await requirePartner();if(ctx.active&&ctx.institution.allow_partner_themes)items.push({id:"themes",title:"Temas institucionais",icon:"write",direct:true,items:[{label:"Temas institucionais",href:"/parceria/temas",icon:"write"}]});}
    if(membership.role==="manager")items.push({id:"contract",title:"Contrato",icon:"clipboard",direct:true,items:[{label:"Contrato",href:"/parceria/contrato",icon:"clipboard"}]});
    return <PlatformSidebarClient name={name} role={student?"partner_student":manager?"partner_manager":"partner_teacher"} groups={items} homeAreas={["/parceria"]} accountKey={user.id}>{children}</PlatformSidebarClient>;
  }
  const access=await getWorkspaceContext(user.id);
  const name=access.name?.trim()||user.email?.split("@")[0]||"Minha conta";
  return <PlatformSidebarClient name={name} role={access.role} groups={buildNavigation(access)} homeAreas={workspaceHomes(access)} accountKey={user.id}>{children}</PlatformSidebarClient>;
}
