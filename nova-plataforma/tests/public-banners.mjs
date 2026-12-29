import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import ts from 'typescript';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';

const require=createRequire(import.meta.url);
process.env.NEXT_PUBLIC_SUPABASE_URL='https://example.invalid';
const compile=(path,resolve=require)=>{
 const source=readFileSync(new URL(path,import.meta.url),'utf8');
 const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText;
 const module={exports:{}};
 new Function('require','module','exports',code)(resolve,module,module.exports);
 return module.exports;
};
const design=compile('../src/lib/platform-design.ts');
const carousel=compile('../src/components/banner-carousel.tsx');
const PublicBanners=compile('../src/components/public-banners.tsx',id=>id==='@/lib/platform-design'?design:id==='./banner-carousel'?carousel:require(id)).default;
const banner={id:'test',brand:'mentoria',title:'Título interno',body:'Texto visível',image_path:'banners/aprovados.webp',image_alt:'Aprovados',placement:'top',link_label:'Botão',link_href:'/cadastro',sort_order:0,published:true,starts_on:null,ends_on:null};
const render=(b)=>renderToStaticMarkup(React.createElement(PublicBanners,{brand:'mentoria',banners:[{...banner,...b}]}));
const photo=render({display_mode:'image_only'});
assert.match(photo,/<img[^>]*class="block h-auto w-full"/);
assert.match(photo,/alt="Aprovados"/);
assert.doesNotMatch(photo,/Título interno|Texto visível|Botão|grid-cols|object-contain|<h2|<a href=/);
const mixed=render({display_mode:'image_text'});
assert.match(mixed,/<h2[^>]*>Título interno<\/h2>/);
assert.match(mixed,/Texto visível/);
assert.match(mixed,/<a href="\/cadastro"/);
assert.equal(render({display_mode:'image_only',image_path:null}),'');
assert.match(render({image_path:null}),/Título interno/);
const full=render({display_mode:'full_width_carousel'});
assert.match(full,/aria-label="Carrossel de destaques"/);
assert.match(full,/<img[^>]*class="block h-auto w-full"/);
assert.doesNotMatch(full,/max-w-7xl|Título interno|Texto visível|Botão|rounded-3xl|px-6|Banner anterior/);
const slides=[
 {...banner,id:'b',sort_order:20,display_mode:'full_width_carousel',image_alt:'Segundo',image_path:'banners/segundo.png'},
 {...banner,id:'a',sort_order:10,display_mode:'full_width_carousel',image_alt:'Primeiro',image_path:'banners/primeiro.png'},
 {...banner,id:'c',sort_order:30,display_mode:'image_text'},
 {...banner,id:'d',brand:'redacao',display_mode:'full_width_carousel',image_alt:'Outra marca'},
 {...banner,id:'e',placement:'below_hero',display_mode:'full_width_carousel',image_alt:'Outra posição'}
];
const grouped=renderToStaticMarkup(React.createElement(PublicBanners,{brand:'mentoria',placement:'top',banners:slides}));
assert.equal((grouped.match(/aria-label="Carrossel de destaques"/g)||[]).length,1);
assert.match(grouped,/alt="Primeiro"/);
assert.match(grouped,/aria-label="Banner anterior"/);
assert.match(grouped,/aria-label="Próximo banner"/);
assert.match(grouped,/aria-label="Pausar rotação automática"/);
assert.match(grouped,/aria-label="Ir para o banner 2"/);
assert.doesNotMatch(grouped,/Outra marca|Outra posição/);
assert.ok(grouped.indexOf('Carrossel de destaques')<grouped.indexOf('max-w-7xl'));
assert.match(grouped,/<h2[^>]*>Título interno<\/h2>/);
assert.equal(render({display_mode:'full_width_carousel',image_path:null}),'');
console.log('Banner layouts: image-only, full-bleed carousel order and controls, brand and placement isolation, normal cards, invalid empty images.');
