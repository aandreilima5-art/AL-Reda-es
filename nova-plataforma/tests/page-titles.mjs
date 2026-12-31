import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import {join} from "node:path";
import {defaultPalettes,readPalettes,validatePalettes,paletteChecks,paletteCss} from "../src/lib/platform-palette.ts";
const src=new URL("../src/",import.meta.url);
const read=p=>readFileSync(new URL(p,src),"utf8");
const defaults=defaultPalettes();
const old=structuredClone(defaults);
old.light.card="#eee6f7";
old.light.cardText="#20383f";
delete old.light.pageTitle;delete old.light.pageTitleText;
delete old.dark.pageTitle;delete old.dark.pageTitleText;
const restored=readPalettes(old);
assert.equal(restored.light.card,"#eee6f7");
assert.equal(restored.light.pageTitle,defaults.light.pageTitle);
const draft=structuredClone(defaults);
draft.light.pageTitle="#352452";draft.light.pageTitleText="#ffffff";
assert.doesNotThrow(()=>validatePalettes(draft));
assert.equal(draft.dark.pageTitle,defaults.dark.pageTitle);
assert.equal(draft.light.card,defaults.light.card);
assert(paletteCss(draft).includes("--rsa-palette-pageTitle:#352452"));
draft.light.pageTitleText="#352452";
assert.throws(()=>validatePalettes(draft),/Texto da ilha de título/);
assert(paletteChecks(draft.light).some(x=>x.foreground==="pageTitleText"&&x.ratio<4.5));
draft.light.pageTitle="</style><script>bad</script>";
assert.throws(()=>validatePalettes(draft),/Cor inválida/);
assert(!paletteCss(draft).includes("<script>"));
const exempt=new Set(["app/page.tsx","app/mentoria/page.tsx","app/parceria/acesso/[slug]/page.tsx","app/parceria/acesso/[slug]/entry-login.tsx"]);
let coverage=0;
function scan(dir){
 for(const item of readdirSync(new URL(dir,src),{withFileTypes:true})){
  const path=join(dir,item.name);
  if(item.isDirectory()){scan(path+"/");continue;}
  if(!path.endsWith(".tsx"))continue;
  const s=read(path);
  if(exempt.has(path)){assert(!s.includes("data-rsa-page-title"),path);continue;}
  const headings=(s.match(/<h1\b/g)||[]).length;
  if(headings){assert((s.match(/data-rsa-page-title=/g)||[]).length>=headings,path);coverage+=headings;}
 }
}
scan("app/");scan("components/");
assert(coverage>=90);
for(const p of ["admin/questoes/page.tsx","profissional/questoes/page.tsx"])assert(read("app/"+p).includes("StaffQuestionBank"));
assert(read("components/question-bank/staff-page.tsx").includes("data-rsa-page-title"));
assert(read("app/student/questoes/page.tsx").includes("ActivityHeatmap"));
assert(read("app/layout.tsx").includes("page-titles.css"));
console.log("Page title coverage, homepage exclusions, independent palettes, contrast validation and heatmap preserved: "+coverage+" h1 titles.");
