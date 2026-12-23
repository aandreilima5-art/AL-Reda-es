import assert from "node:assert/strict";
import {buildNavigation,activeNavHref} from "../src/lib/platform-navigation.ts";
const access={role:"admin",corrector:false,monitor:false,interactive:false,instructor:false,teacher:false,mentor:false,mentorship:false,support:false,unread:0};
const flatten=groups=>groups.flatMap(g=>g.items.map(i=>i.href));
const admin=buildNavigation(access);
assert.equal(admin.length,7);
for(const href of ["/admin","/admin/cursos","/admin/questoes","/admin/matriculas","/admin/instrutores","/admin/professores/acessos","/admin/professores/disciplinas","/admin/alunos","/admin/conteudo","/admin/equipe","/admin/redacoes","/admin/corretores","/admin/monitores","/admin/duvidas","/admin/monitoria","/admin/acompanhamento","/admin/mentoria","/admin/financeiro","/admin/planos","/admin/pagamentos","/admin/compras","/admin/creditos","/admin/notificacoes","/admin/atendimento","/notificacoes","/mensagens"])assert.ok(flatten(admin).includes(href),href);
assert.equal(activeNavHref(admin,"/admin/questoes/123"),"/admin/questoes");
assert.equal(activeNavHref(admin,"/admin/professores/disciplinas"),"/admin/professores/disciplinas");
const student=buildNavigation({...access,role:"student",unread:12});
for(const href of ["/student","/student/calendario","/student/redacoes","/student/questoes","/student/historico","/student/aulas","/student/monitoria","/student/monitoria-interativa","/student/duvidas","/student/acompanhamento","/student/notificacoes","/mensagens","/atendimento","/student/planos-creditos"])assert.ok(flatten(student).includes(href),href);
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
