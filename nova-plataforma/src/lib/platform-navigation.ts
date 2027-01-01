export type NavIcon = "home"|"book"|"questions"|"write"|"calendar"|"students"|"people"|"study"|"wallet"|"chat"|"bell"|"support"|"settings"|"sign-in"|"user-plus"|"history"|"chart"|"clipboard"|"briefcase"|"layers";
export type NavItem = {label:string;href:string;icon?:NavIcon;count?:number};
export type NavGroup = {id:string;title:string;icon:NavIcon;items:NavItem[];direct?:boolean};
export type NavigationAccess = {role:string;corrector:boolean;monitor:boolean;interactive:boolean;instructor:boolean;teacher:boolean;mentor:boolean;mentorship:boolean;support:boolean;unread:number};
const item=(label:string,href:string,icon?:NavIcon,count?:number):NavItem=>({label,href,icon,count});
const direct=(id:string,label:string,href:string,icon:NavIcon):NavGroup=>({id,title:label,icon,items:[item(label,href,icon)],direct:true});
const group=(id:string,title:string,icon:NavIcon,items:NavItem[]):NavGroup=>({id,title,icon,items});

export function buildNavigation(a:NavigationAccess):NavGroup[]{
 const {role}=a;
 if(role==="guest")return [
  direct("home","Início","/","home"),
  direct("mentorship","Mentoria","/mentoria","study"),
  direct("plans","Conhecer planos","/planos","wallet"),
  direct("signin","Entrar","/login","sign-in"),
  direct("signup","Criar conta","/cadastro","user-plus")
 ];
 const questionStaff=a.corrector||a.monitor||a.interactive||a.instructor||a.teacher||a.mentor;
 let groups:NavGroup[]=[];
 if(role==="admin"){
  groups=[
   direct("dashboard","Painel geral","/admin","home"),
   direct("questions","Banco de questões","/admin/questoes","questions"),
   group("academic","Ensino","book",[
    item("Parcerias","/admin/parcerias"),item("Cursos","/admin/cursos"),item("Turmas","/admin/turmas"),item("Matrículas","/admin/matriculas"),
    item("Banco de temas e eixos","/admin/temas"),item("Conteúdo e avisos","/admin/conteudo"),item("Personalização e configurações","/admin/personalizacao"),item("Cores e contraste","/admin/visual"),item("Inteligência pedagógica","/admin/inteligencia-pedagogica")
   ]),
   group("services","Serviços","study",[
    item("Redações","/admin/redacoes"),item("Monitoria de redação","/admin/monitoria"),item("Monitoria de simulados","/admin/acompanhamento"),
    item("Central de dúvidas","/admin/duvidas"),item("Mentoria","/admin/mentoria"),item("Modelos de correção","/admin/modelos-correcao"),item("Agenda profissional unificada","/profissional/agenda","calendar"),
    ...(a.interactive?[item("Minha área do monitor","/monitoria-interativa")]:[])
   ]),
   group("people","Pessoas e equipe","people",[
    item("Alunos","/admin/alunos"),item("Contas criadas","/admin/contas"),item("Instrutores","/admin/instrutores"),item("Corretores","/admin/corretores"),
    item("Gestão de monitores","/admin/monitores"),item("Regras de monitoria","/admin/monitores/configuracao"),item("Acessos de professores","/admin/professores/acessos"),item("Disciplinas dos professores","/admin/professores/disciplinas"),
    item("Nossa equipe","/admin/equipe"),item("Depoimentos","/admin/depoimentos"),item("Administradores","/admin/administradores"),item("Redefinir senhas","/admin/senhas")
   ]),
   group("finance","Financeiro","wallet",[
    item("Central financeira","/admin/financeiro"),item("Planos e pacotes","/admin/planos"),item("Pagamentos","/admin/pagamentos"),item("Compras","/admin/compras"),
    item("Créditos","/admin/creditos"),item("Cupons e bolsas","/admin/cupons"),item("PIX","/admin/pix"),item("Remuneração da equipe","/admin/remuneracao")
   ]),
  ];
 }else if(role==="student"){
  groups=[
   direct("dashboard","Início e meus cursos","/student","home"),
   direct("calendar","Calendário","/student/calendario","calendar"),
   direct("essays","Minhas redações","/student/redacoes","write"),
   direct("performance","Desempenho","/student/desempenho","chart"),
   direct("questions","Banco de questões","/student/questoes","questions"),
   group("study","Acompanhamento","study",[
    ...(a.mentorship?[item("Minha mentoria","/student/mentoria")]:[]),
    item("Monitoria de redação","/student/monitoria"),item("Monitoria interativa","/student/monitoria-interativa"),item("Monitoria individual","/student/monitoria-individual"),
    item("Aulas particulares","/student/aulas"),item("Correção de simulados","/student/acompanhamento"),item("Meus agendamentos","/student/agendamentos"),item("Histórico","/student/historico")
   ]),
   direct("credits","Planos e créditos","/student/planos-creditos","wallet"),
  ];
  const other=[
   ...(questionStaff?[item("Gerenciar questões","/profissional/questoes")]:[]),
   ...(a.corrector?[item("Correção de redações","/corrector")]:[]),
   ...(a.monitor?[item("Monitoria de simulados","/acompanhamento-monitor")]:[]),
   ...(a.interactive?[item("Área do monitor","/monitoria-interativa"),item("Inteligência pedagógica","/monitoria-interativa/inteligencia-pedagogica"),item("Agenda individual","/monitoria-interativa/individual"),item("Listas de exercícios","/profissional/listas")]:[]),
   ...(a.instructor?[item("Meus cursos como instrutor","/instructor")]:[]),
   ...(a.teacher?[item("Aulas particulares como professor","/professor"),...(!a.interactive?[item("Listas de exercícios","/profissional/listas")]:[])]:[]),
   ...(a.mentor?[item("Ambiente de mentoria","/mentor")]:[]),
   ...(questionStaff||a.support?[item("Minha remuneração","/conta/remuneracao","wallet")]:[])
  ];
  if(a.corrector||a.monitor||a.interactive||a.teacher||a.mentor)other.unshift(item("Agenda profissional unificada","/profissional/agenda","calendar"));
  if(other.length)groups.push(group("other","Área profissional","briefcase",other));
 }else{
  const dashboard=a.interactive?"/profissional":role==="corrector"?"/corrector":role==="instructor"?"/instructor":role==="mentor"?"/mentor":"/profissional";
  groups=[direct("dashboard","Painel inicial",dashboard,"home")];
  if(questionStaff)groups.push(direct("questions","Gerenciar questões","/profissional/questoes","questions"));
  const services=[
   ...(a.corrector?[item("Correção de redações","/corrector")]:[]),
   ...(a.monitor?[item("Monitoria de simulados","/acompanhamento-monitor")]:[]),
   ...(a.interactive?[item("Monitoria interativa","/monitoria-interativa"),item("Inteligência pedagógica","/monitoria-interativa/inteligencia-pedagogica","chart"),item("Agenda individual","/monitoria-interativa/individual"),item("Listas de exercícios","/profissional/listas")]:[]),
   ...(a.instructor?[item("Meus cursos","/instructor")]:[]),
   ...(a.teacher?[item("Aulas particulares","/professor"),...(!a.interactive?[item("Listas de exercícios","/profissional/listas")]:[])]:[]),
   ...(a.mentor||role==="mentor"?[item("Mentoria","/mentor"),item("Agenda da mentoria","/mentor/agenda")]:[])
  ].filter(i=>i.href!==dashboard);
  // The professional dashboard itself may be the same route as one service.
  if(services.length)groups.push(group("services","Meus serviços","study",services));
  if(a.corrector||a.monitor||a.interactive||a.teacher||a.mentor||role==="mentor")groups.push(direct("professional-agenda","Agenda unificada","/profissional/agenda","calendar"));
  groups.push(direct("own-pay","Minha remuneração","/conta/remuneracao","wallet"));
 }
 const communication=role==="student"?[
  item("Notificações","/student/notificacoes","bell",a.unread),item("Mensagens","/mensagens"),item("Minhas dúvidas","/student/duvidas"),item("Atendimento","/atendimento")
 ]:[
  item("Meus avisos","/notificacoes","bell",a.unread),item("Mensagens","/mensagens"),
  ...(role==="admin"?[item("Notificações da plataforma","/admin/notificacoes"),item("Central de atendimento","/admin/atendimento")]:[item("Meus atendimentos","/atendimento")])
 ];
 if(role!=="admin"&&a.support)communication.push(item("Fila de atendimento","/atendimento/equipe"));
 groups.push(group("communication","Comunicação","chat",communication));
 return groups;
}
export function activeNavHref(groups:NavGroup[],pathname:string):string|undefined{
 return groups.flatMap(g=>g.items).map(i=>i.href).filter(h=>pathname===h||(h!=="/"&&pathname.startsWith(h+"/"))).sort((a,b)=>b.length-a.length)[0];
}

// The logo points to the workspace, not the public landing page. Only known,
// authorized destinations can be remembered across shared screens in a tab.
export function workspaceHomes(a:NavigationAccess):string[]{
 if(a.role==="guest")return ["/"];
 const homes=[
  ...(a.role==="admin"?["/admin"]:[]),
  ...(a.role==="student"?["/student"]:[]),
  ...(a.corrector?["/corrector","/corrector/monitoria"]:[]),
  ...(a.monitor?["/acompanhamento-monitor"]:[]),
  ...(a.interactive||(a.role==="corrector"&&a.corrector)?["/monitoria-interativa"]:[]),
  ...(a.instructor?["/instructor"]:[]),
  ...(a.teacher?["/professor"]:[]),
  ...(a.mentor||a.role==="mentor"||a.role==="admin"?["/mentor"]:[]),
  ...(a.support||a.role==="admin"?["/atendimento/equipe"]:[]),
 ];
 if(a.corrector||a.interactive||a.instructor||a.teacher||a.mentor||a.role==="mentor"||a.role==="admin")homes.push("/profissional");
 return homes;
}
export function workspaceForPath(pathname:string,homes:string[]):string|undefined{
 // /profissional/* contains shared pages (student records, question bank,
 // meeting-room settings), not a separate professional role.
 if(pathname==="/profissional"&&homes.includes("/profissional"))return "/profissional";
 return homes.filter(h=>h!=="/"&&h!=="/profissional"&&(pathname===h||pathname.startsWith(h+"/"))).sort((a,b)=>b.length-a.length)[0];
}
export function workspaceHome(pathname:string,role:string,homes:string[],remembered?:string):string{
 if(role==="guest")return "/";
 const current=workspaceForPath(pathname,homes);
 if(current)return current;
 const sharedProfessional=pathname.startsWith("/profissional/");
 if(remembered&&homes.includes(remembered)&&(!sharedProfessional||remembered!=="/student"))return remembered;
 if(role==="admin"&&homes.includes("/admin"))return "/admin";
 if(role==="student"&&!sharedProfessional&&homes.includes("/student"))return "/student";
 // On shared professional pages reached directly, choose the profile's own
 // workspace or the role selector when there are multiple professional areas.
 const byRole:Record<string,string>={corrector:"/corrector",mentor:"/mentor",instructor:"/instructor",teacher:"/professor"};
 if(homes.includes(byRole[role]))return byRole[role];
 const professional=homes.filter(h=>!["/student","/admin","/profissional","/corrector/monitoria"].includes(h));
 if(professional.length===1)return professional[0];
 if(homes.includes("/profissional"))return "/profissional";
 return professional[0]||"/conta";
}
