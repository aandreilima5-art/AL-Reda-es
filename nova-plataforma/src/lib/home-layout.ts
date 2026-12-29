import {createCanvas,normalizeCanvas,type VisualCanvas} from './visual-canvas';
import type {BrandKind} from './application-brand';
import {heroDefaults,safeHref,type BrandConfig} from './platform-design';

export const SECTION_TYPES=['hero','text','image','split','cards','faq','testimonials','banners','cta','canvas','carousel'] as const;
export type SectionType=typeof SECTION_TYPES[number];
export const sectionLabels:Record<SectionType,string>={hero:'Apresentação',text:'Texto',image:'Imagem',split:'Imagem e texto',cards:'Cards / benefícios',faq:'Perguntas frequentes',testimonials:'Depoimentos',banners:'Banners / carrossel',cta:'Chamada para ação',canvas:'Composição livre',carousel:'Carrossel visual'};
export type HomeLink={label:string;href:string};
export type HomeCard={id:string;title:string;body:string;image:string;alt:string;link:HomeLink};
export type HomeSection={
 id:string;type:SectionType;enabled:boolean;name:string;kicker:string;title:string;body:string;image:string;alt:string;
 buttons:HomeLink[];cards:HomeCard[];layout:'left'|'right'|'center';width:'container'|'full';tone:'plain'|'surface'|'accent';
 canvas?:VisualCanvas; spacing:'none'|'compact'|'normal'|'large';columns:2|3|4;placement:'top'|'below_hero';maxHeight:number;fit:'contain'|'cover';interval:number;
};
export type Palette={background:string;surface:string;accent:string};
export type HomeLayout={
 version:1;appearance:{light:Palette;dark:Palette;font:'sans'|'serif'|'rounded';width:number;radius:number};
 nav:{links:HomeLink[];sticky:boolean;signupLabel:string;loginLabel:string;accessLabel:string};
 footer:{enabled:boolean;text:string;links:HomeLink[]};sections:HomeSection[];
 metadata:{title:string;description:string};
};
export const defaultPalettes={light:{background:'#f4f2eb',surface:'#fffdf8',accent:'#245a70'},dark:{background:'#132232',surface:'#172936',accent:'#477b91'}};
export const emptyLink=():HomeLink=>({label:'',href:''});
export function newCard(id:string,title='',body=''):HomeCard{return {id,title,body,image:'',alt:'',link:emptyLink()};}
export function newSection(type:SectionType,id:string,patch:Partial<HomeSection>={}):HomeSection{return {
 id,type,enabled:true,name:sectionLabels[type],kicker:'',title:'',body:'',image:'',alt:'',buttons:[],cards:[],layout:type==='hero'||type==='split'?'right':'center',width:['banners','canvas','carousel'].includes(type)?'full':'container',
 tone:type==='cta'?'accent':'plain',spacing:['banners','canvas','carousel'].includes(type)?'none':'normal',columns:3,placement:'top',maxHeight:0,fit:'contain',interval:6,...(['canvas','carousel'].includes(type)?{canvas:createCanvas()}:{}),...patch
};}
export function initialHome(brand:BrandKind,config:BrandConfig):HomeLayout{
 const isWriting=brand==='redacao',d={...heroDefaults[brand],...config};
 const cards=isWriting?[newCard('feature-1','Temas para praticar','Propostas direcionadas aos principais concursos e bancas.'),newCard('feature-2','Correção especializada','Análises detalhadas, notas e comentários para evoluir.'),newCard('feature-3','Monitorias','Encontros para tirar dúvidas e aprimorar sua escrita.')]:[newCard('step-1','Diagnóstico','Entenda seu momento, seus objetivos e os pontos que precisam de atenção.'),newCard('step-2','Planejamento','Organize uma rotina realista, com prioridades, metas e acompanhamento.'),newCard('step-3','Acompanhamento','Revise seu progresso e ajuste estratégias até a prova.')];
 return {version:1,appearance:{light:{...defaultPalettes.light},dark:{...defaultPalettes.dark},font:'sans',width:1280,radius:22},
 nav:{sticky:true,signupLabel:'Começar grátis',loginLabel:'Entrar',accessLabel:'Acessar plataforma',links:[{label:'Planos',href:'/planos'},{label:'Sobre nós',href:'/sobre-nos'}]},
 footer:{enabled:true,text:config.footer_text||(isWriting?'Redações S.A. • Educação e preparação.':'Mentoria S.A. • Mentoria e preparação.'),links:[]},
 metadata:{title:(isWriting?'Redações S.A.':'Mentoria S.A.')+' | Plataforma de Ensino',description:d.hero_body||''},
 sections:[
 newSection('banners','top-banners',{name:'Banners do topo',placement:'top'}),
 newSection('hero','hero',{title:d.hero_title||'',kicker:d.hero_kicker||'',body:d.hero_body||'',spacing:'large',buttons:[{label:d.hero_cta||'',href:d.hero_cta_href||'/cadastro'},{label:isWriting?'Conhecer os planos':'Voltar para redação',href:isWriting?'/planos':'/'}],cards:isWriting?[newCard('demo','Redação • Correção','Pratique, receba feedback por competência e acompanhe sua evolução.')]:[newCard('demo','Seu plano de evolução','Definir objetivo e prova\nOrganizar ciclo de estudos\nAcompanhar metas semanais\nRevisar resultados')]}),
 newSection('banners','below-banners',{name:'Banners após apresentação',placement:'below_hero'}),
 newSection('cards','features',{name:isWriting?'Diferenciais':'Como funciona',enabled:config.show_features!==false,kicker:isWriting?'Tudo em um só lugar':'Como funciona',title:isWriting?'Treine com direção. Evolua com consistência.':'Estratégia que acompanha sua realidade.',cards}),
 newSection('cta','cta',{name:'Chamada para ação',enabled:config.show_features!==false,title:isWriting?'Conheça nossa área de mentoria.':'Sua preparação merece um plano.',body:isWriting?'Precisa de orientação nos estudos?':'Acompanhamento, estratégia e organização para seus estudos.',buttons:[{label:isWriting?'Explorar mentoria':'Criar minha conta',href:isWriting?'/mentoria':'/cadastro'}]}),
 newSection('testimonials','testimonials',{enabled:isWriting&&config.show_testimonials!==false,kicker:'Quem já estudou com a gente',title:'Histórias reais. Resultados que inspiram.',tone:'surface'})
 ]};
}

const record=(v:unknown):Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{};
const txt=(v:unknown,max:number)=>typeof v==='string'?v.trim().slice(0,max):'';
const pick=<const T extends string>(v:unknown,values:readonly T[],fallback:T):T=>typeof v==='string'&&values.includes(v as T)?v as T:fallback;
const int=(v:unknown,min:number,max:number,fallback:number)=>typeof v==='number'&&Number.isInteger(v)&&v>=min&&v<=max?v:fallback;
const id=(v:unknown)=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,64}$/.test(v)?v:'';
export const hex=(v:unknown,fallback:string)=>typeof v==='string'&&/^#[a-f0-9]{6}$/i.test(v)?v:fallback;
export function readableInk(color:string){const values=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255).map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4);return (values[0]*.2126+values[1]*.7152+values[2]*.0722)>.179?'#000000':'#ffffff';}
const imagePath=(v:unknown,strict:boolean)=>{const s=txt(v,220);if(s&&!/^[-a-zA-Z0-9_/]+\.(png|webp|jpg)$/.test(s)){if(strict)throw new Error('Caminho de imagem inválido. Envie uma imagem pelo editor.');return '';}return s;};
function links(v:unknown,max:number,strict:boolean,draft=false):HomeLink[]{
 if(!Array.isArray(v))return [];
 if(v.length>max&&strict)throw new Error('Quantidade de links excedida.');
 return v.slice(0,max).map(raw=>{const r=record(raw),label=txt(r.label,80),href=txt(r.href,500),safe=safeHref(href);if(strict&&((href&&!safe)||!!label!==!!safe))throw new Error('Confira os textos e destinos dos botões e links. Use um link interno ou HTTPS.');return {label,href:draft&&!strict?href:safe};}).filter(r=>draft&&!strict||r.label&&r.href);
}
function palette(v:unknown,defaults:Palette):Palette{const x=record(v);return {background:hex(x.background,defaults.background),surface:hex(x.surface,defaults.surface),accent:hex(x.accent,defaults.accent)};}
// Untrusted input is a bounded data model, never HTML, JS or arbitrary CSS.
export function normalizeHome(value:unknown,brand:BrandKind,config:BrandConfig={},strict=false,draft=false):HomeLayout{
 const fallback=initialHome(brand,config),root=record(value);
 if(root.version!==1||!Array.isArray(root.sections)){if(strict)throw new Error('Configuração de página inválida.');return fallback;}
 if(root.sections.length>30&&strict)throw new Error('Use até 30 seções por página.');
 const a=record(root.appearance),n=record(root.nav),f=record(root.footer),m=record(root.metadata),ids=new Set<string>(),sections:HomeSection[]=[];
 for(const raw of root.sections.slice(0,30)){
  const r=record(raw),sid=id(r.id),type=pick(r.type,SECTION_TYPES,'text');
  if(!sid||ids.has(sid)||!SECTION_TYPES.includes(r.type as SectionType)){if(strict)throw new Error('Seção inválida ou duplicada.');continue;}ids.add(sid);
  const cids=new Set<string>(),cards:HomeCard[]=[];
  if(Array.isArray(r.cards)){if(r.cards.length>12&&strict)throw new Error('Use até 12 cards por seção.');for(const c of r.cards.slice(0,12)){const item=record(c),cid=id(item.id);if(!cid||cids.has(cid)){if(strict)throw new Error('Card inválido ou duplicado.');continue;}cids.add(cid);cards.push({id:cid,title:txt(item.title,180),body:txt(item.body,1800),image:imagePath(item.image,strict),alt:txt(item.alt,180),link:links([item.link],1,strict,draft)[0]||emptyLink()});}}
  sections.push(newSection(type,sid,{name:txt(r.name,90)||sectionLabels[type],enabled:r.enabled!==false,kicker:txt(r.kicker,120),title:txt(r.title,220),body:txt(r.body,3000),image:imagePath(r.image,strict),alt:txt(r.alt,180),buttons:links(r.buttons,3,strict,draft),cards,layout:pick(r.layout,['left','right','center'],'center'),width:pick(r.width,['container','full'],'container'),tone:pick(r.tone,['plain','surface','accent'],'plain'),spacing:pick(r.spacing,['none','compact','normal','large'],'normal'),columns:int(r.columns,2,4,3) as 2|3|4,placement:pick(r.placement,['top','below_hero'],'top'),maxHeight:int(r.maxHeight,0,1200,0),fit:pick(r.fit,['contain','cover'],'contain'),interval:int(r.interval,3,30,6),...(['canvas','carousel'].includes(type)?{canvas:normalizeCanvas(r.canvas??createCanvas(),strict,draft)}:{})}));
 }
 return {version:1,appearance:{light:palette(a.light,defaultPalettes.light),dark:palette(a.dark,defaultPalettes.dark),font:pick(a.font,['sans','serif','rounded'],'sans'),width:int(a.width,720,1600,1280),radius:int(a.radius,0,40,22)},nav:{sticky:n.sticky!==false,signupLabel:txt(n.signupLabel,60)||fallback.nav.signupLabel,loginLabel:txt(n.loginLabel,60)||fallback.nav.loginLabel,accessLabel:txt(n.accessLabel,60)||fallback.nav.accessLabel,links:links(n.links,8,strict,draft)},footer:{enabled:f.enabled!==false,text:txt(f.text,500),links:links(f.links,8,strict,draft)},metadata:{title:txt(m.title,100)||fallback.metadata.title,description:txt(m.description,300)},sections};
}
