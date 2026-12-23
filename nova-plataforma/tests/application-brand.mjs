import assert from "node:assert/strict";
import {applicationBrand,APPLICATION_BRANDS} from "../src/lib/application-brand.ts";
for(const path of ["/","/corrector","/corrector/monitoria","/corrector/redacoes/abc","/student/redacoes","/student/redacoes/abc","/student/redacoes/monitoria/abc","/student/monitoria","/admin/redacoes","/admin/corretores","/admin/monitoria","/admin/modelos-correcao","/admin/temas","/planos/curso/enem"]){
 assert.equal(applicationBrand(path).name,"Redações S.A.",path);
}
for(const path of ["/student","/student/cursos/enem","/student/calendario","/student/mentoria","/student/questoes","/student/monitoria-interativa","/student/acompanhamento","/student/aulas","/student/planos-creditos","/admin","/admin/questoes","/admin/mentoria","/admin/monitores","/admin/acompanhamento","/mentor","/professor","/instructor","/acompanhamento-monitor","/monitoria-interativa","/profissional","/mensagens","/conta","/mentoria","/planos/mentoria"]){
 assert.equal(applicationBrand(path).name,"Mentoria S.A.",path);
}
assert.equal(applicationBrand("/profissional/aluno/abc","/admin","essay").kind,"redacao");
assert.equal(applicationBrand("/profissional/aluno/abc","/corrector").kind,"redacao");
assert.equal(applicationBrand("/profissional/aluno/abc","/corrector","simulado").kind,"mentoria");
assert.equal(applicationBrand("/profissional/aluno/abc","/mentor").kind,"mentoria");
assert.equal(applicationBrand("/mensagens","/corrector").kind,"mentoria");
assert.ok(APPLICATION_BRANDS.mentoria.logoSrc.startsWith("/"));
console.log("PASS: general and writing identities, exact route boundaries, generic messages and shared student records.");
