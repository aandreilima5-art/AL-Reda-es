import {safeHref} from './platform-design';

export const DEVICES=['desktop','tablet','mobile'] as const;
export type Device=typeof DEVICES[number];
export const DEVICE_WIDTH:Record<Device,number>={desktop:1200,tablet:768,mobile:390};
export const ELEMENT_TYPES=['image','text','heading','button','shape'] as const;
export type ElementType=typeof ELEMENT_TYPES[number];
export const elementLabels:Record<ElementType,string>={image:'Imagem',text:'Texto',heading:'Título',button:'Botão',shape:'Forma'};
export type Geometry={x:number;y:number;w:number;h:number;fontSize:number;hidden:boolean};
export type CanvasElement={
 id:string;kind:ElementType;name:string;text:string;image:string;alt:string;href:string;
 geometry:Record<Device,Geometry>;opacity:number;rotation:number;radius:number;fill:string;color:string;
 borderColor:string;borderWidth:number;shadow:boolean;fit:'contain'|'cover'|'fill';focalX:number;focalY:number;
 weight:400|500|600|700|800|900;align:'left'|'center'|'right';font:'inherit'|'sans'|'serif'|'rounded';italic:boolean;lineHeight:number;letterSpacing:number;
};
export type CanvasSlide={id:string;name:string;background:string;backgroundImage:string;backgroundFit:'cover'|'contain';backgroundOpacity:number;overlay:string;overlayOpacity:number;elements:CanvasElement[]};
export type VisualCanvas={heights:Record<Device,number>;slides:CanvasSlide[];autoplay:boolean;interval:number;arrows:boolean;dots:boolean;transition:'none'|'fade';loop:boolean};
const record=(v:unknown):Record<string,unknown>=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{};
const txt=(v:unknown,max:number)=>typeof v==='string'?v.slice(0,max):'';
const pick=<T extends string>(v:unknown,values:readonly T[],fallback:T):T=>typeof v==='string'&&values.includes(v as T)?v as T:fallback;
const num=(v:unknown,min:number,max:number,fallback:number)=>typeof v==='number'&&Number.isFinite(v)?Math.round(Math.min(max,Math.max(min,v))*10)/10:fallback;
const ident=(v:unknown)=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,64}$/.test(v)?v:'';
export function canvasColor(v:unknown,fallback:string){return typeof v==='string'&&/^(transparent|#[0-9a-f]{6})$/i.test(v)?v.toLowerCase():fallback;}
function image(v:unknown,strict:boolean){const s=txt(v,220);if(s&&!/^[-a-zA-Z0-9_/]+\.(png|webp|jpg)$/.test(s)){if(strict)throw new Error('Imagem do editor inválida.');return '';}return s;}
export function clampGeometry(g:Geometry):Geometry{const w=num(g.w,2,100,30),h=num(g.h,2,100,20);return {...g,w,h,x:num(g.x,0,100-w,0),y:num(g.y,0,100-h,0)};}
export function createElement(kind:ElementType,id:string):CanvasElement{
 const text=kind==='heading'?'Seu título aqui':kind==='text'?'Escreva seu texto aqui.':kind==='button'?'Conheça nossos planos':'';
 const geo={x:8,y:8,w:kind==='image'?44:kind==='button'?28:65,h:kind==='image'?70:kind==='button'?14:kind==='shape'?35:22,fontSize:kind==='heading'?54:kind==='button'?19:24,hidden:false};
 return {id,kind,name:elementLabels[kind],text,image:'',alt:'',href:kind==='button'?'/planos':'',geometry:{desktop:{...geo},tablet:{...geo,fontSize:Math.round(geo.fontSize*.8)},mobile:{...geo,x:5,w:kind==='image'?90:kind==='button'?75:90,h:kind==='image'?48:kind==='button'?12:25,fontSize:kind==='heading'?32:kind==='button'?16:18}},opacity:100,rotation:0,radius:kind==='button'?12:0,fill:kind==='button'?'#cbea65':kind==='shape'?'#245a70':'transparent',color:kind==='button'?'#103d49':'#ffffff',borderColor:'#ffffff',borderWidth:0,shadow:false,fit:'contain',focalX:50,focalY:50,weight:kind==='heading'?800:kind==='button'?700:400,align:kind==='button'?'center':'left',font:'inherit',italic:false,lineHeight:1.2,letterSpacing:0};
}
export function createSlide(id:string):CanvasSlide{return {id,name:'Slide',background:'#103d49',backgroundImage:'',backgroundFit:'cover',backgroundOpacity:100,overlay:'#000000',overlayOpacity:0,elements:[]};}
export function createCanvas():VisualCanvas{return {heights:{desktop:480,tablet:420,mobile:480},slides:[createSlide('slide-1')],autoplay:true,interval:6,arrows:true,dots:true,transition:'fade',loop:true};}
export function normalizeCanvas(value:unknown,strict=false,draft=false):VisualCanvas{
 const r=record(value),d=createCanvas(),heights=record(r.heights);
 const slides=Array.isArray(r.slides)?r.slides:[];
 if(strict&&(!slides.length||slides.length>12))throw new Error('Crie de 1 a 12 slides por seção visual.');
 const ids=new Set<string>(),result:CanvasSlide[]=[];
 for(const raw of slides.slice(0,12)){
  const s=record(raw),id=ident(s.id);if(!id||ids.has(id)){if(strict)throw new Error('Slide inválido ou duplicado.');continue;}ids.add(id);
  const eids=new Set<string>(),elements:CanvasElement[]=[];
  const list=Array.isArray(s.elements)?s.elements:[];
  if(strict&&list.length>24)throw new Error('Use até 24 elementos por slide.');
  for(const rawEl of list.slice(0,24)){
   const e=record(rawEl),eid=ident(e.id),kind=pick(e.kind,ELEMENT_TYPES,'text');
   if(!eid||eids.has(eid)||!ELEMENT_TYPES.includes(e.kind as ElementType)){if(strict)throw new Error('Elemento inválido ou duplicado.');continue;}eids.add(eid);
   const base=createElement(kind,eid),geometry=record(e.geometry),href=txt(e.href,500),safe=safeHref(href);
   if(strict&&href&&!safe)throw new Error('Use links internos ou HTTPS nos elementos.');
   const positions={} as Record<Device,Geometry>;
   for(const device of DEVICES){const g=record(geometry[device]),b=base.geometry[device];positions[device]=clampGeometry({x:num(g.x,0,100,b.x),y:num(g.y,0,100,b.y),w:num(g.w,2,100,b.w),h:num(g.h,2,100,b.h),fontSize:num(g.fontSize,8,160,b.fontSize),hidden:g.hidden===true});}
   const weight=Number(e.weight);
   elements.push({...base,name:txt(e.name,80)||base.name,text:txt(e.text,3000),image:image(e.image,strict),alt:txt(e.alt,180),href:draft&&!strict?href:safe,geometry:positions,opacity:num(e.opacity,0,100,100),rotation:num(e.rotation,-180,180,0),radius:num(e.radius,0,300,base.radius),fill:canvasColor(e.fill,base.fill),color:canvasColor(e.color,base.color),borderColor:canvasColor(e.borderColor,base.borderColor),borderWidth:num(e.borderWidth,0,20,0),shadow:e.shadow===true,fit:pick(e.fit,['contain','cover','fill'],base.fit),focalX:num(e.focalX,0,100,50),focalY:num(e.focalY,0,100,50),weight:([400,500,600,700,800,900].includes(weight)?weight:base.weight) as CanvasElement['weight'],align:pick(e.align,['left','center','right'],base.align),font:pick(e.font,['inherit','sans','serif','rounded'],'inherit'),italic:e.italic===true,lineHeight:num(e.lineHeight,.8,2.5,1.2),letterSpacing:num(e.letterSpacing,-3,15,0)});
  }
  result.push({id,name:txt(s.name,80)||'Slide',background:canvasColor(s.background,'#103d49'),backgroundImage:image(s.backgroundImage,strict),backgroundFit:pick(s.backgroundFit,['cover','contain'],'cover'),backgroundOpacity:num(s.backgroundOpacity,0,100,100),overlay:canvasColor(s.overlay,'#000000'),overlayOpacity:num(s.overlayOpacity,0,100,0),elements});
 }
 return {heights:{desktop:num(heights.desktop,100,1400,d.heights.desktop),tablet:num(heights.tablet,100,1400,d.heights.tablet),mobile:num(heights.mobile,100,1400,d.heights.mobile)},slides:result.length?result:d.slides,autoplay:r.autoplay!==false,interval:num(r.interval,2,60,6),arrows:r.arrows!==false,dots:r.dots!==false,transition:pick(r.transition,['none','fade'],'fade'),loop:r.loop!==false};
}
