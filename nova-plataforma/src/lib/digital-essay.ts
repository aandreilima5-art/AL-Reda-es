export type Criterion = {id:string;title:string;description:string|null;max_score:number;sort_order:number};
export type Rubric = {id:string;title:string;max_score:number;instructions:string|null;rubric_criteria:Criterion[]};
export type Point = [number,number];
export type Mark = {id:string;page:number;criterionId:string|null;kind:"pen"|"highlight";points:Point[]} | {id:string;page:number;criterionId:string|null;kind:"comment";point:Point;text:string};
export type SourceSnapshot = {kind:"text";text:string}|{kind:"file";path:string};
export type DocumentSource = {kind:"text";text:string}|{kind:"file";url:string};
export type DigitalFeedback = {version:1;source:SourceSnapshot;marks:Mark[];criterionFeedback:Record<string,string>;colors:Record<string,string>};
export const GENERAL_COLOR="#4b5563";
const PALETTE=["#b92338","#185bb1","#167449","#7b32a3","#b85b0b","#087d89","#a13371","#6d6d12","#714b2a","#31518e","#6b1576","#267b37"];
export const orderedCriteria=(criteria:Criterion[])=>[...criteria].sort((a,b)=>a.sort_order-b.sort_order||a.id.localeCompare(b.id));
export function criterionColors(criteria:Criterion[]):Record<string,string>{
 return Object.fromEntries(orderedCriteria(criteria).map((c,i)=>[c.id,PALETTE[i]||`hsl(${(i*137.508)%360} 72% 32%)`]));
}
export const markColor=(mark:Mark,colors:Record<string,string>)=>mark.criterionId&&colors[mark.criterionId]||GENERAL_COLOR;
export const MAX_MARKS=350;
export const MAX_POINTS=24000;
export const MAX_AUDIO_BYTES=20*1024*1024;
export const AUDIO_TYPES:Record<string,string>={"audio/webm":"webm","audio/ogg":"ogg","audio/mp4":"m4a","audio/mpeg":"mp3","audio/wav":"wav","audio/x-wav":"wav","audio/x-m4a":"m4a","audio/aac":"aac"};
export const audioMime=(type:string)=>type.split(";")[0].trim().toLowerCase();
const isObject=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const isPoint=(v:unknown):v is Point=>Array.isArray(v)&&v.length===2&&v.every(n=>typeof n==="number"&&Number.isFinite(n)&&n>=0&&n<=1);
const roundPoint=(p:Point):Point=>[Math.round(p[0]*10000)/10000,Math.round(p[1]*10000)/10000];
export function validateDigitalFeedback(raw:string,criteria:Criterion[],source:SourceSnapshot):DigitalFeedback{
 if(raw.length>850000)throw new Error("Há muitas marcações. Salve uma versão com menos pontos.");
 let input:unknown;try{input=JSON.parse(raw);}catch{throw new Error("Marcações inválidas.");}
 if(!isObject(input)||!Array.isArray(input.marks)||input.marks.length>MAX_MARKS||!isObject(input.criterionFeedback))throw new Error("Formato de marcações inválido.");
 const ids=new Set(criteria.map(c=>c.id)), markIds=new Set<string>();
 let numPoints=0;
 const marks:Mark[]=input.marks.map((m:unknown)=>{
  if(!isObject(m)||typeof m.id!=="string"||!/^[-a-zA-Z0-9]{1,64}$/.test(m.id)||markIds.has(m.id)||typeof m.page!=="number"||!Number.isInteger(m.page)||m.page<1||m.page>2000||(m.criterionId!==null&&(typeof m.criterionId!=="string"||!ids.has(m.criterionId))))throw new Error("Uma marcação pertence a uma página ou competência inválida.");
  markIds.add(m.id);const base={id:m.id,page:m.page,criterionId:m.criterionId as string|null};
  if(m.kind==="comment"){
   if(!isPoint(m.point)||typeof m.text!=="string"||!m.text.trim()||m.text.length>1000)throw new Error("Comentário inválido.");
   return {...base,kind:"comment",point:roundPoint(m.point),text:m.text.trim()};
  }
  if((m.kind!=="pen"&&m.kind!=="highlight")||!Array.isArray(m.points)||m.points.length<1||m.points.length>2000||!m.points.every(isPoint))throw new Error("Traçado inválido.");
  numPoints+=m.points.length;if(numPoints>MAX_POINTS)throw new Error("Limite de marcações alcançado.");
  return {...base,kind:m.kind,points:(m.points as Point[]).map(roundPoint)};
 });
 const criterionFeedback:Record<string,string>={};
 for(const [id,text] of Object.entries(input.criterionFeedback)){
  if(!ids.has(id)||typeof text!=="string"||text.length>4000)throw new Error("Devolutiva por competência inválida.");
  if(text.trim())criterionFeedback[id]=text.trim();
 }
 return {version:1,source,marks,criterionFeedback,colors:criterionColors(criteria)};
}
export function readDigitalFeedback(raw:unknown):DigitalFeedback|null{
 if(!isObject(raw)||raw.version!==1||!isObject(raw.source)||!Array.isArray(raw.marks)||!isObject(raw.colors)||!isObject(raw.criterionFeedback))return null;
 if(!(raw.source.kind==="text"&&typeof raw.source.text==="string"||raw.source.kind==="file"&&typeof raw.source.path==="string"))return null;
 const colorEntries=Object.entries(raw.colors);
 if(colorEntries.length>100||colorEntries.some(([,color])=>typeof color!=="string"||!/^#[0-9a-f]{6}$|^hsl\([0-9.]+ 72% 32%\)$/i.test(color)))return null;
 try{
  const criteria=colorEntries.map(([id],i)=>({id,title:id,description:null,max_score:0,sort_order:i}));
  const checked=validateDigitalFeedback(JSON.stringify({marks:raw.marks,criterionFeedback:raw.criterionFeedback}),criteria,raw.source as SourceSnapshot);
  return {...checked,colors:Object.fromEntries(colorEntries) as Record<string,string>};
 }catch{return null;}
}
export function pathForAudio(correctorId:string,assignmentId:string,path:string){
 const parts=path.split("/");
 return parts.length===3&&parts[0]===correctorId&&parts[1]===assignmentId&&/^[0-9a-f-]{36}\.(webm|ogg|m4a|mp3|wav|aac)$/i.test(parts[2]);
}
export function markDistance(mark:Mark,p:Point,width:number,height:number){
 const scaled=(a:Point,b:Point)=>Math.hypot((a[0]-b[0])*width,(a[1]-b[1])*height);
 if(mark.kind==="comment")return scaled(mark.point,p);
 let dist=scaled(mark.points[0],p);
 for(let i=1;i<mark.points.length;i++){
  const a=mark.points[i-1], b=mark.points[i], dx=(b[0]-a[0])*width, dy=(b[1]-a[1])*height;
  const length=dx*dx+dy*dy;
  const fraction=length?Math.max(0,Math.min(1,((p[0]-a[0])*width*dx+(p[1]-a[1])*height*dy)/length)):0;
  dist=Math.min(dist,scaled([a[0]+(b[0]-a[0])*fraction,a[1]+(b[1]-a[1])*fraction],p));
 }
 return dist;
}
