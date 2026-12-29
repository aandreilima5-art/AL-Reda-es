import {PDFDocument,StandardFonts,rgb,type PDFFont,type PDFPage,type PDFImage} from "pdf-lib";
import type {PrintExam,PrintItem} from "./print-types";

const W=595.28,H=841.89,M=30,INK=rgb(.10,.17,.19),PETROL=rgb(.06,.22,.27),GRAY=rgb(.35,.40,.42),LINE=rgb(.80,.84,.84),WHITE=rgb(1,1,1),BLUE=rgb(.09,.39,.77),PALE=rgb(.94,.96,.97);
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

function rule(p:PDFPage,x1:number,y:number,x2:number,color=LINE,thickness=.55){p.drawLine({start:{x:x1,y},end:{x:x2,y},color,thickness});}
function monogram(p:PDFPage,x:number,y:number,size:number){
 // Vector rendition of public/logo-redacoes.svg (the existing Redações S.A. R mark).
 const s=size/1024,cx=x+512*s,cy=y+512*s;
 p.drawCircle({x:cx,y:cy,size:510*s,color:WHITE});
 p.drawCircle({x:cx,y:cy,size:456*s,borderColor:BLUE,borderWidth:38*s});
 p.drawSvgPath("M269 252H510C662 252 737 313 737 423c0 74-39 119-107 143l145 206H557l-97-169v169H269V252Z",{x,y:y+size,scale:s,color:BLUE});
 p.drawSvgPath("M337 435c42-48 98-72 162-72s120 24 162 72c-42 48-98 72-162 72s-120-24-162-72Z",{x,y:y+size,scale:s,color:WHITE});
 p.drawCircle({x:x+502*s,y:y+size-435*s,size:52*s,color:rgb(0,0,0)});
}
function footer(doc:PDFDocument,t:Typography,label:string){
 const pages=doc.getPages();for(const [i,p] of pages.entries()){
  rule(p,M,31,W-M);t.draw(p,"REDAÇÕES S.A.  |  "+label,M,17,8,false,GRAY);
  const n=String(i+1)+" / "+pages.length;t.draw(p,n,W-M-t.width(n,8),17,8,true,PETROL);
 }
}
function heading(p:PDFPage,t:Typography,title:string,kicker:string,compact=false){
 const mark=compact?30:43,top=H-20;
 p.drawRectangle({x:0,y:H-5,width:W,height:5,color:PETROL});
 monogram(p,M,top-mark,mark);
 const x=M+mark+12;
 t.draw(p,"REDAÇÕES S.A.",x,top-12,compact?10:13,true,PETROL);
 t.draw(p,kicker,x,top-25,8.5,true,GRAY);
 let y=top-mark-13;
 const size=compact?10.2:13;
 for(const line of t.lines(title,W-2*M,size,true)){t.draw(p,line,M,y,size,true,INK);y-=size+4;}
 rule(p,M,y+5,W-M,PETROL,.85);return y-9;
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
 const doc=await PDFDocument.create();doc.setTitle(exam.title+" | Caderno de questões");doc.setAuthor("Redações S.A.");doc.setCreator("Redações S.A.");
 const t=typography(await fonts(doc)),images=await imageData(exam.items,doc);
 const gap=22,colW=(W-2*M-gap)/2,body=9.5,leading=12.2,bottom=49;
 let page=doc.addPage([W,H]),top=0,y=0,col=0;
 const x=()=>M+col*(colW+gap);
 function startPage(first=false){
  if(!first)page=doc.addPage([W,H]);col=0;
  if(first){
   y=heading(page,t,exam.title,"CADERNO DE QUESTÕES");
   for(const line of t.lines(exam.items.length+" questões • Use o cartão-resposta correspondente. Não responda às posições anuladas ou indisponíveis.",W-2*M,8.7)){t.draw(page,line,M,y,8.7,false,GRAY);y-=11.5;}
   y-=7;
  }else{
   pCompact();
  }
  top=y;
  page.drawLine({start:{x:W/2,y:top+7},end:{x:W/2,y:bottom-5},thickness:.6,color:LINE});
 }
 function pCompact(){
  page.drawRectangle({x:0,y:H-5,width:W,height:5,color:PETROL});monogram(page,M,H-42,25);
  t.draw(page,"REDAÇÕES S.A.",M+34,H-27,10,true,PETROL);
  const label="CADERNO DE QUESTÕES";t.draw(page,label,W-M-t.width(label,8.2,true),H-27,8.2,true,GRAY);
  let headerY=H-53;
  for(const line of t.lines(exam.title,W-2*M,8.4)){t.draw(page,line,M,headerY,8.4,false,GRAY);headerY-=10.8;}
  rule(page,M,headerY+3,W-M);y=headerY-12;
 }
 function nextColumn(){if(col===0){col=1;y=top;}else startPage();}
 function ensure(h:number){if(y-h<bottom)nextColumn();}
 function textLines(lines:string[],indent=0){
  for(const line of lines){ensure(leading);if(line)t.draw(page,line,x()+indent,y,body);y-=leading;}
 }
 startPage(true);
 for(const q of exam.items){
  const missing=q.annulled||q.unavailable;
  const stem=missing?[]:t.lines(q.stem,colW,body);
  const options=missing?[]:displayOptions(q).map(o=>({label:o.label,lines:t.lines(o.text,colW-16,body)}));
  const picture=missing?undefined:images.get(q.number);
  const scale=picture?Math.min(colW/picture.width,270/picture.height,1.35):0;
  const imgHeight=picture?picture.height*scale:0;
  const headerH=17,ending=12;
  const contentH=missing?18:stem.length*leading+(imgHeight?imgHeight+10:0)+(q.kind==="discursive"?45:options.reduce((n,o)=>n+Math.max(1,o.lines.length)*leading+1.7,0));
  const blockH=headerH+contentH+ending;
  // Keep a question whole whenever it fits a column. Oversize blocks may flow into the next column.
  if(blockH<=top-bottom&&y-blockH<bottom)nextColumn();
  ensure(headerH+leading);
  const qLabel="QUESTÃO "+String(q.number).padStart(2,"0");
  t.draw(page,qLabel,x(),y,10.5,true,PETROL);
  const labelW=t.width(qLabel,10.5,true);
  rule(page,x()+labelW+9,y+3.3,x()+colW,LINE,.6);
  y-=headerH;
  if(missing){
   t.draw(page,q.annulled?"Anulada no gabarito oficial.":"Questão temporariamente indisponível.",x(),y,8.7,false,GRAY);y-=18;
  }else{
   textLines(stem);
   if(picture){
    ensure(imgHeight+10);page.drawImage(picture,{x:x()+(colW-picture.width*scale)/2,y:y-imgHeight+4,width:picture.width*scale,height:imgHeight});y-=imgHeight+10;
   }
   if(q.kind==="discursive"){
    ensure(45);for(let i=0;i<3;i++){rule(page,x(),y-5,x()+colW);y-=15;}
   }else for(const o of options){
    ensure(leading);
    t.draw(page,o.label+")",x(),y,body,true,PETROL);
    textLines(o.lines.length?o.lines:[""],16);y-=1.7;
   }
  }
  y-=ending;
 }
 footer(doc,t,"Caderno de questões");return doc.save();
}

export async function makeAnswerPdf(exam:PrintExam){
 const doc=await PDFDocument.create();doc.setTitle(exam.title+" | Cartão-resposta");doc.setAuthor("Redações S.A.");doc.setCreator("Redações S.A.");
 const t=typography(await fonts(doc)),perPage=90;
 for(let offset=0;offset<exam.items.length;offset+=perPage){
  const p=doc.addPage([W,H]);let y=heading(p,t,exam.title,"CARTÃO-RESPOSTA");
  t.draw(p,"NOME",M,y,8,true,GRAY);t.draw(p,"DATA",W-M-116,y,8,true,GRAY);
  rule(p,M,y-17,W-M-140,PETROL,.65);rule(p,W-M-116,y-17,W-M,PETROL,.65);
  y-=31;
  for(const line of t.lines("Preencha uma única bolha por questão com caneta escura. Deixe as anuladas, indisponíveis e não respondidas em branco. Ao enviar a foto, oculte seus dados pessoais.",W-2*M,8.6)){t.draw(p,line,M,y,8.6,false,GRAY);y-=11;}
  y-=11;
  const chunk=exam.items.slice(offset,offset+perPage),rows=Math.ceil(chunk.length/3);
  const cols=Math.ceil(chunk.length/rows),gap=12,colW=(W-2*M-2*gap)/3;
  const left=M;
  const maxOptions=Math.max(5,...chunk.map(q=>q.options.length));
  const bubbleStart=43,step=(colW-bubbleStart-13)/Math.max(maxOptions-1,1),radius=Math.min(6.4,step*.36);
  const headerH=22,gridTop=y,gridBody=y-headerH;
  const rowH=Math.min(19.5,(gridBody-55)/Math.max(rows,1)),gridBottom=gridBody-rows*rowH;
  // Four optical reference marks surround the response matrix (nothing personal encoded).
  for(const xx of [M-12,W-M+5])for(const yy of [gridTop-6,gridBottom+1])p.drawRectangle({x:xx,y:yy,width:6.5,height:6.5,color:rgb(0,0,0)});
  for(let c=0;c<cols;c++){
   const x=left+c*(colW+gap);
   p.drawRectangle({x,y:gridTop-headerH,width:colW,height:headerH,color:PETROL});
   t.draw(p,"Nº",x+8,gridTop-14,8.5,true,WHITE);
   for(let j=0;j<maxOptions;j++){
    const a=String.fromCharCode(65+j),bx=x+bubbleStart+j*step;
    t.draw(p,a,bx-t.width(a,8.4,true)/2,gridTop-14,8.4,true,WHITE);
   }
   p.drawRectangle({x,y:gridBottom,width:colW,height:rows*rowH,borderWidth:.5,borderColor:LINE});
  }
  for(const [i,q] of chunk.entries()){
   const c=Math.floor(i/rows),r=i%rows,x=left+c*(colW+gap),rowTop=gridBody-r*rowH,center=rowTop-rowH/2;
   if(r%2===1)p.drawRectangle({x:x+.5,y:rowTop-rowH+.5,width:colW-1,height:rowH-1,color:PALE});
   rule(p,x,rowTop-rowH,x+colW,LINE,.35);
   t.draw(p,String(q.number).padStart(2,"0"),x+8,center-3.2,9,true,INK);
   if(q.annulled||q.unavailable||q.kind==="discursive"){
    t.draw(p,q.annulled?"ANULADA":q.unavailable?"INDISPONÍVEL":"DISCURSIVA",x+40,center-3,8,true,GRAY);continue;
   }
   const letters=q.kind==="true_false"?["C","E"]:q.options.map((_,j)=>String.fromCharCode(65+j));
   for(const a of letters){
    const j=a.charCodeAt(0)-65,bx=x+bubbleStart+j*step;
    p.drawCircle({x:bx,y:center,size:radius,borderWidth:.85,borderColor:INK,color:WHITE});
   }
  }
 }
 footer(doc,t,"Cartão-resposta");return doc.save();
}
export function printFilename(title:string,kind:"prova"|"cartao"){
 const slug=title.normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-zA-Z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,100);
 return (slug||"simulado")+"-"+(kind==="prova"?"caderno":"cartao-resposta")+".pdf";
}
