import {PDFDocument,StandardFonts,rgb,type PDFFont,type PDFPage,type PDFImage} from "pdf-lib";
import type {PrintExam,PrintItem} from "./print-types";

const W=595.28,H=841.89,M=40,INK=rgb(.10,.17,.19),PETROL=rgb(.06,.22,.27),GRAY=rgb(.35,.40,.42),LINE=rgb(.80,.84,.84),WHITE=rgb(1,1,1);
const UPPER:Record<string,string>={"⁰":"0","¹":"1","²":"2","³":"3","⁴":"4","⁵":"5","⁶":"6","⁷":"7","⁸":"8","⁹":"9","⁺":"+","⁻":"−","ⁿ":"n","ˣ":"x","ᵏ":"k","ᶿ":"θ"};
const LOWER:Record<string,string>={"₀":"0","₁":"1","₂":"2","₃":"3","₄":"4","₅":"5","₆":"6","₇":"7","₈":"8","₉":"9","ₐ":"a","ᵣ":"r"};
const EQUIVALENTS:Record<string,string>={"Ω":"Ω","∆":"Δ","⋅":"·","ꞌ":"'","ʼ":"'","𝛔":"σ","𝛍":"μ","𝛉":"θ","𝐗":"X","\u00a0":" ","\u2009":" ","\u202f":" ","\u200b":"","\ufeff":""};
type Glyph={text:string;font:PDFFont;scale:number;rise:number;mark?:"bar"|"equilibrium"};
type Fonts={regular:PDFFont;bold:PDFFont;symbol:PDFFont};
async function fonts(doc:PDFDocument):Promise<Fonts>{const [regular,bold,symbol]=await Promise.all([doc.embedFont(StandardFonts.Helvetica),doc.embedFont(StandardFonts.HelveticaBold),doc.embedFont(StandardFonts.Symbol)]);return {regular,bold,symbol};}

function typography(f:Fonts){
 const sets=new Map([[f.regular,new Set(f.regular.getCharacterSet())],[f.bold,new Set(f.bold.getCharacterSet())],[f.symbol,new Set(f.symbol.getCharacterSet())]]);
 const has=(font:PDFFont,c:string)=>sets.get(font)?.has(c.codePointAt(0)!);
 function glyph(original:string,bold:boolean):Glyph{
  const font=bold?f.bold:f.regular;
  if(original==="\u0304")return {text:"",font,scale:1,rise:0,mark:"bar"};
  if(original==="⇌")return {text:"",font,scale:1,rise:0,mark:"equilibrium"};
  const scale=UPPER[original]||LOWER[original]?.length?0.72:1;
  const rise=UPPER[original]?0.42:LOWER[original]?-.23:0;
  let c=UPPER[original]??LOWER[original]??EQUIVALENTS[original]??original;
  if(c==="\t")c=" ";
  if(!c)return {text:"",font,scale,rise};
  if(has(font,c))return {text:c,font,scale,rise};
  if(has(f.symbol,c))return {text:c,font:f.symbol,scale,rise};
  const alias:Record<string,string>={"Δ":"∆","Ω":"Ω","μ":"µ","−":"-"};if(alias[c]&&has(f.symbol,alias[c]))return {text:alias[c],font:f.symbol,scale,rise};
  if(c==="μ"&&has(font,"µ"))return {text:"µ",font,scale,rise};
  if(c==="−")return {text:"-",font,scale,rise};
  // Do not silently drop a new formula character. The user can retry after review.
  throw Error("Caractere não suportado no PDF: "+original+" (U+"+original.codePointAt(0)!.toString(16).toUpperCase()+").");
 }
 function glyphs(t:string,bold=false){return [...t.normalize("NFC")].map(c=>glyph(c,bold));}
 function advance(g:Glyph,size:number){return g.mark==="equilibrium"?size*.96:g.mark==="bar"||!g.text?0:g.font.widthOfTextAtSize(g.text,size*g.scale);}
 function width(t:string,size:number,bold=false){return glyphs(t,bold).reduce((sum,g)=>sum+advance(g,size),0);}
 function draw(page:PDFPage,t:string,x:number,y:number,size:number,bold=false,color=INK){
  let cursor=x,prev=0,runText="",runFont:PDFFont|null=null,runScale=1,runRise=0,runX=x;
  const flush=()=>{if(runText&&runFont)page.drawText(runText,{x:runX,y:y+runRise*size,size:size*runScale,font:runFont,color});runText="";runFont=null;};
  for(const g of glyphs(t,bold)){
   const n=advance(g,size);
   if(g.mark){flush();if(g.mark==="bar"){page.drawLine({start:{x:cursor-prev,y:y+size*.88},end:{x:cursor,y:y+size*.88},thickness:.55,color});}
    else {const top=y+size*.60,bottom=y+size*.26,end=cursor+n-size*.12,left=cursor+size*.08,arrow=size*.19;
     page.drawLine({start:{x:left,y:top},end:{x:end,y:top},thickness:.65,color});page.drawLine({start:{x:end-arrow,y:top+arrow*.6},end:{x:end,y:top},thickness:.65,color});
     page.drawLine({start:{x:end,y:bottom},end:{x:left,y:bottom},thickness:.65,color});page.drawLine({start:{x:left+arrow,y:bottom-arrow*.6},end:{x:left,y:bottom},thickness:.65,color});}
   }else if(g.text){
    if(runFont!==g.font||runScale!==g.scale||runRise!==g.rise){flush();runFont=g.font;runScale=g.scale;runRise=g.rise;runX=cursor;}
    runText+=g.text;
   }
   if(n>0)prev=n;cursor+=n;
  }flush();
 }
 function lines(t:string,maxWidth:number,size:number,bold=false):string[]{
  const out:string[]=[];
  for(const paragraph of t.replace(/\r\n?/g,"\n").split("\n")){
   let line="";
   for(const word of paragraph.trim().split(/\s+/).filter(Boolean)){
    const candidate=line?line+" "+word:word;
    if(width(candidate,size,bold)<=maxWidth){line=candidate;continue;}
    if(line){out.push(line);line="";}
    if(width(word,size,bold)<=maxWidth){line=word;continue;}
    for(const char of [...word]){if(line&&width(line+char,size,bold)>maxWidth){out.push(line);line="";}line+=char;}
   }
   out.push(line);
  }
  return out;
 }
 return {draw,lines,width};
}
type Typography=ReturnType<typeof typography>;
function footer(doc:PDFDocument,t:Typography,label:string){
 const pages=doc.getPages();for(const [i,p] of pages.entries()){
  p.drawLine({start:{x:M,y:34},end:{x:W-M,y:34},thickness:.6,color:LINE});
  t.draw(p,"Mentoria S.A. | "+label,M,21,8,false,GRAY);
  const n=(i+1)+" / "+pages.length;t.draw(p,n,W-M-t.width(n,8),21,8,false,GRAY);
 }
}
function heading(page:PDFPage,t:Typography,title:string,kicker:string){
 page.drawRectangle({x:0,y:H-14,width:W,height:14,color:PETROL});
 t.draw(page,"MENTORIA S.A.",M,H-43,15,true,PETROL);t.draw(page,kicker,M,H-61,9,true,GRAY);
 let y=H-83;
 for(const line of t.lines(title,W-2*M,15,true)){t.draw(page,line,M,y,15,true,INK);y-=19;}
 page.drawLine({start:{x:M,y:y+5},end:{x:W-M,y:y+5},color:LINE,thickness:.8});
 return y-14;
}
async function imageData(items:PrintItem[],doc:PDFDocument){
 const images=new Map<number,PDFImage>(),withImages=items.filter(q=>q.image_url);
 for(let i=0;i<withImages.length;i+=5)await Promise.all(withImages.slice(i,i+5).map(async q=>{
  try{
   const response=await fetch(q.image_url!,{credentials:"omit",cache:"no-store"});
   if(!response.ok)throw Error("Imagem indisponível.");
   const bytes=new Uint8Array(await response.arrayBuffer());
   if(bytes.length<8)throw Error("Imagem inválida.");
   const picture=bytes[0]===137&&bytes[1]===80?await doc.embedPng(bytes):bytes[0]===255&&bytes[1]===216?await doc.embedJpg(bytes):null;
   if(!picture)throw Error("Formato inválido.");
   images.set(q.number,picture);
  }catch{throw Error("Não foi possível baixar a imagem de apoio da questão "+q.number+". Tente novamente.");}
 }));
 return images;
}
function displayOptions(q:PrintItem){
 if(q.kind==="discursive")return [];
 return q.options.map((o,i)=>({label:q.kind==="true_false"?(i===0?"C":"E"):String.fromCharCode(65+i),text:o}));
}
export async function makeQuestionPdf(exam:PrintExam){
 const doc=await PDFDocument.create();doc.setTitle(exam.title+" | Caderno de questões");doc.setAuthor("Mentoria S.A.");doc.setCreator("Mentoria S.A.");
 const t=typography(await fonts(doc)),images=await imageData(exam.items,doc);let page=doc.addPage([W,H]),y=0;
 const top=H-87,bottom=51,body=10.7,leading=15;
 function newPage(first=false){if(!first)page=doc.addPage([W,H]);if(first){y=heading(page,t,exam.title,"CADERNO DE QUESTÕES");t.draw(page,exam.items.length+" posições · Sem gabarito de correção",M,y,9,false,GRAY);y-=19;for(const line of t.lines("Marque suas respostas no cartão-resposta correspondente. Questões sinalizadas como anuladas ou indisponíveis não devem ser respondidas.",W-2*M,10)){t.draw(page,line,M,y,10);y-=14;}y-=14;}else{page.drawRectangle({x:0,y:H-10,width:W,height:10,color:PETROL});t.draw(page,"MENTORIA S.A.  |  CADERNO DE QUESTÕES",M,H-38,9,true,PETROL);page.drawLine({start:{x:M,y:H-49},end:{x:W-M,y:H-49},thickness:.6,color:LINE});y=H-67;}}
 function ensure(h:number){if(y-h<bottom)newPage();}
 function paragraphs(lines:string[],x:number,sz=body,spacing=leading){for(const line of lines){ensure(spacing);if(line)t.draw(page,line,x,y,sz);y-=spacing;}}
 newPage(true);
 for(const q of exam.items){
  const stem=q.annulled||q.unavailable?[]:t.lines(q.stem,W-2*M,body);
  const options=displayOptions(q).map(o=>t.lines(o.label+") "+o.text,W-2*M-13,body));
  const picture=images.get(q.number);
  const scale=picture?Math.min((W-2*M)/picture.width,340/picture.height,1.35):0;
  const imgHeight=picture?picture.height*scale:0;
  const blockHeight=31+stem.length*leading+(imgHeight?imgHeight+17:0)+options.reduce((n,l)=>n+l.length*leading+3,0)+(q.kind==="discursive"?55:0)+18;
  if(blockHeight<top-bottom&&y-blockHeight<bottom)newPage();
  ensure(34);t.draw(page,"QUESTÃO "+String(q.number).padStart(2,"0"),M,y,12,true,PETROL);y-=20;
  if(q.annulled||q.unavailable){t.draw(page,q.annulled?"Anulada no gabarito oficial.":"Questão temporariamente indisponível.",M,y,10,false,GRAY);y-=24;}
  else{
   paragraphs(stem,M);
   if(picture){ensure(imgHeight+15);page.drawImage(picture,{x:M+(W-2*M-picture.width*scale)/2,y:y-imgHeight+5,width:picture.width*scale,height:imgHeight});y-=imgHeight+15;}
   if(q.kind==="discursive"){ensure(55);for(let i=0;i<3;i++){page.drawLine({start:{x:M,y:y-5},end:{x:W-M,y:y-5},color:LINE,thickness:.5});y-=17;}}
   else for(const lines of options){paragraphs(lines,M+13);y-=3;}
  }
  y-=4;ensure(12);page.drawLine({start:{x:M,y:y},end:{x:W-M,y:y},thickness:.5,color:LINE});y-=19;
 }
 footer(doc,t,"Caderno para resolução");return doc.save();
}
export async function makeAnswerPdf(exam:PrintExam){
 const doc=await PDFDocument.create();doc.setTitle(exam.title+" | Cartão-resposta");doc.setAuthor("Mentoria S.A.");doc.setCreator("Mentoria S.A.");
 const t=typography(await fonts(doc)),maxRows=28,perPage=maxRows*3;
 for(let offset=0;offset<exam.items.length;offset+=perPage){
  const p=doc.addPage([W,H]);let y=heading(p,t,exam.title,"CARTÃO-RESPOSTA");
  t.draw(p,"Identificação (opcional): ___________________________________",M,y,10);y-=17;t.draw(p,"Data: ____ / ____ / ______",M,y,10);y-=22;
  for(const line of t.lines("Preencha completamente uma única bolha por questão, com caneta escura. Deixe em branco questões não respondidas, anuladas ou indisponíveis. Se enviar à IA, cubra dados pessoais.",W-2*M,9.7)){t.draw(p,line,M,y,9.7);y-=13;}
  y-=12;
  const chunk=exam.items.slice(offset,offset+perPage),rows=Math.ceil(chunk.length/3),rowH=Math.min(17.7,(y-53)/Math.max(rows,1)),colW=(W-2*M)/3;
  // Reference marks support future optical reading; no answer or student identifier encoded.
  for(const x of [M-11,W-M+4])for(const yy of [y+6,y-rows*rowH-4])p.drawRectangle({x,y:yy,width:6,height:6,color:INK});
  for(const [i,q] of chunk.entries()){
   const col=Math.floor(i/rows),r=i%rows,x=M+col*colW,yy=y-r*rowH;
   p.drawLine({start:{x:x+2,y:yy-5},end:{x:x+colW-5,y:yy-5},thickness:.35,color:LINE});
   t.draw(p,String(q.number).padStart(2,"0"),x+3,yy+1,9,true);
   if(q.annulled||q.unavailable||q.kind==="discursive"){
    t.draw(p,q.annulled?"ANULADA":q.unavailable?"INDISPONÍVEL":"DISCURSIVA",x+34,yy+1,8,true,GRAY);continue;
   }
   const letters=q.kind==="true_false"?["C","E"]:q.options.map((_,j)=>String.fromCharCode(65+j));
   const step=Math.min(23,(colW-39)/Math.max(letters.length,1)),radius=Math.min(6.1,step*.36);
   for(const [j,a] of letters.entries()){
    const bx=x+40+j*step;
    p.drawCircle({x:bx,y:yy+4,size:radius,borderWidth:.85,borderColor:INK,color:WHITE});
    t.draw(p,a,bx-t.width(a,7)/2,yy+1.5,7,false,INK);
   }
  }
 }
 footer(doc,t,"Cartão-resposta");return doc.save();
}
export function printFilename(title:string,kind:"prova"|"cartao"){
 const slug=title.normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-zA-Z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,100);
 return (slug||"simulado")+"-"+(kind==="prova"?"caderno":"cartao-resposta")+".pdf";
}
