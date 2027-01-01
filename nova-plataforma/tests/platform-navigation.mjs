import assert from "node:assert/strict";
import {buildNavigation,activeNavHref,workspaceHomes,workspaceForPath,workspaceHome} from "../src/lib/platform-navigation.ts";
const access={role:"admin",corrector:false,monitor:false,interactive:false,instructor:false,teacher:false,mentor:false,mentorship:false,support:false,unread:0};
const flatten=groups=>groups.flatMap(g=>g.items.map(i=>i.href));
const admin=buildNavigation(access);
assert.equal(admin.length,7);
for(const href of ["/admin","/admin/parcerias","/admin/cursos","/admin/questoes","/admin/matriculas","/admin/instrutores","/admin/professores/acessos","/admin/professores/disciplinas","/admin/alunos","/admin/conteudo","/admin/personalizacao","/admin/equipe","/admin/redacoes","/admin/corretores","/admin/monitores","/admin/duvidas","/admin/monitoria","/admin/acompanhamento","/admin/mentoria","/admin/financeiro","/admin/planos","/admin/pagamentos","/admin/compras","/admin/creditos","/admin/notificacoes","/admin/atendimento","/notificacoes","/mensagens"])assert.ok(flatten(admin).includes(href),href);
assert.equal(activeNavHref(admin,"/admin/questoes/123"),"/admin/questoes");
assert.equal(activeNavHref(admin,"/admin/professores/disciplinas"),"/admin/professores/disciplinas");
const student=buildNavigation({...access,role:"student",unread:12});
for(const href of ["/student","/student/calendario","/student/redacoes","/student/desempenho","/student/questoes","/student/historico","/student/aulas","/student/monitoria","/student/monitoria-interativa","/student/duvidas","/student/acompanhamento","/student/notificacoes","/mensagens","/atendimento","/student/planos-creditos"])assert.ok(flatten(student).includes(href),href);
assert.ok(!flatten(student).includes("/student/mentoria"));
assert.ok(!flatten(student).includes("/admin"));
assert.ok(flatten(buildNavigation({...access,role:"student",mentorship:true})).includes("/student/mentoria"));
assert.ok(flatten(buildNavigation({...access,role:"student",support:true,corrector:true})).includes("/atendimento/equipe"));
assert.ok(flatten(buildNavigation({...access,role:"student",corrector:true})).includes("/profissional/questoes"));
assert.equal(activeNavHref(student,"/student/monitoria-interativa"),"/student/monitoria-interativa");
for(const role of ["admin","student","corrector","mentor","instructor","teacher","guest","account"]){
 const groups=buildNavigation({...access,role,corrector:true,monitor:true,interactive:true,instructor:true,teacher:true,mentor:true,mentorship:true,support:true});
 assert.equal(new Set(flatten(groups)).size,flatten(groups).length,"duplicate route: "+role);
}
console.log("PASS: compact navigation, preserved links, multi-role access, mentorship gating, unique URLs, most-specific active route.");

const multi=workspaceHomes({...access,role:"student",corrector:true,interactive:true,monitor:true,teacher:true,instructor:true,mentor:true,support:true});
for(const [path,home] of [
 ["/student/redacoes/123","/student"],["/corrector/redacoes/123","/corrector"],["/corrector/monitoria","/corrector/monitoria"],["/mentor/agenda","/mentor"],["/professor","/professor"],["/monitoria-interativa","/monitoria-interativa"],["/acompanhamento-monitor/correcao/123","/acompanhamento-monitor"],["/instructor/cursos/123","/instructor"],["/atendimento/equipe","/atendimento/equipe"]
])assert.equal(workspaceHome(path,"student",multi),home,path);
assert.equal(workspaceHome("/profissional/aluno/123","student",multi,"/mentor"),"/mentor");
assert.equal(workspaceHome("/profissional/aluno/123","student",multi,"/student"),"/profissional");
assert.equal(workspaceHome("/mensagens","student",multi,"/corrector/monitoria"),"/corrector/monitoria");
assert.equal(workspaceHome("/conta","student",multi,"https://evil.example"),"/student");
assert.equal(workspaceHome("/admin/questoes","admin",workspaceHomes(access)),"/admin");
assert.equal(workspaceHome("/profissional/aluno/123","admin",workspaceHomes(access),"/admin"),"/admin");
assert.equal(workspaceHome("/conta","student",workspaceHomes({...access,role:"student"}),"/mentor"),"/student");
assert.equal(workspaceHome("/conta","account",workspaceHomes({...access,role:"account"})),"/conta");
assert.equal(workspaceHome("/","guest",["/"]),"/");
assert.equal(workspaceForPath("/profissional/aluno/123",multi),undefined);
console.log("PASS: current workspace home, shared pages, multiple roles, disallowed destinations, guest and account fallback.");
