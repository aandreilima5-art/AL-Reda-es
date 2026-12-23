"use client";

import {useCallback,useEffect,useRef,useState,type PointerEvent as ReactPointerEvent} from "react";
import {ChevronLeft,ChevronRight,Download,Highlighter,MessageSquarePlus,Minus,MousePointer2,Pencil,Plus,RotateCcw,Eraser,FileText} from "lucide-react";
import type {PDFDocumentProxy,PDFDocumentLoadingTask,RenderTask} from "pdfjs-dist";
import {type DocumentSource,type Mark,type Point,markColor,markDistance,MAX_MARKS,MAX_POINTS} from "@/lib/digital-essay";

export type Tool = "navigate"|"pen"|"highlight"|"comment"|"erase";
type Props = {
 source:DocumentSource; marks:Mark[]; colors:Record<string,string>; labels:Record<string,string>;
 tool?:Tool; criterionId?:string|null; disabled?:boolean; onTool?:(tool:Tool)=>void;
 onMarks?:(marks:Mark[])=>void; onUndo?:()=>void; canUndo?:boolean;
};
type Loaded = {kind:"text";pages:string[][]}|{kind:"image";image:HTMLImageElement}|{kind:"pdf";pdf:PDFDocumentProxy};
const BUTTON="rsa-digital-control inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-[var(--rsa-line)] bg-[var(--rsa-surface)] px-3 py-2 text-xs font-semibold text-[var(--rsa-text)] disabled:opacity-40";
const TEXT_WIDTH=794,TEXT_HEIGHT=1123,LEFT=62,TOP=67,LINE_HEIGHT=25,LINES_PER_PAGE=39;

function splitText(text:string,ctx:CanvasRenderingContext2D){
 ctx.font="18px Arial, sans-serif";
 const lines:string[]=[];
 for(const para of text.replace(/\r\n/g,"\n").split("\n")){
  if(!para.trim()){lines.push("");continue;}
  let line="";
  for(const word of para.split(/\s+/)){
   if(!word)continue;
   const next=line?line+" "+word:word;
   if(ctx.measureText(next).width<=TEXT_WIDTH-2*LEFT){line=next;continue;}
   if(line)lines.push(line);
   line="";
   for(const ch of word){if(ctx.measureText(line+ch).width>TEXT_WIDTH-2*LEFT){lines.push(line);line=ch;}else line+=ch;}
  }
  lines.push(line);
 }
 return Array.from({length:Math.max(1,Math.ceil(lines.length/LINES_PER_PAGE))},(_,i)=>lines.slice(i*LINES_PER_PAGE,(i+1)*LINES_PER_PAGE));
}
function drawMark(ctx:CanvasRenderingContext2D,mark:Mark,color:string,w:number,h:number,number:number){
 ctx.save();
 ctx.strokeStyle=color;ctx.fillStyle=color;ctx.lineJoin="round";ctx.lineCap="round";
 if(mark.kind==="comment"){
  const x=mark.point[0]*w,y=mark.point[1]*h,r=Math.max(11,w*.018);
  ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();ctx.strokeStyle="#fff";ctx.lineWidth=Math.max(1,w*.002);ctx.stroke();
  ctx.fillStyle="#fff";ctx.font=`bold ${r*1.15}px Arial`;ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText(String(number),x,y);
 }else{
  ctx.lineWidth=w*(mark.kind==="highlight"?.018:.0037);
  ctx.globalAlpha=mark.kind==="highlight"?.35:1;
  ctx.beginPath();const [x,y]=mark.points[0];ctx.moveTo(x*w,y*h);
  if(mark.points.length===1){ctx.arc(x*w,y*h,ctx.lineWidth/2,0,Math.PI*2);ctx.fill();}
  else{for(const [a,b] of mark.points.slice(1))ctx.lineTo(a*w,b*h);ctx.stroke();}
 }
 ctx.restore();
}
function pointOf(event:ReactPointerEvent<HTMLCanvasElement>):Point{
 const r=event.currentTarget.getBoundingClientRect();
 return [Math.round(Math.min(1,Math.max(0,(event.clientX-r.left)/r.width))*10000)/10000,Math.round(Math.min(1,Math.max(0,(event.clientY-r.top)/r.height))*10000)/10000];
}
const TOOLS: {value:Tool;name:string;icon:typeof Pencil}[]=[
 {value:"navigate",name:"Navegar",icon:MousePointer2},{value:"pen",name:"Lápis",icon:Pencil},{value:"highlight",name:"Marca-texto",icon:Highlighter},{value:"comment",name:"Comentário",icon:MessageSquarePlus},{value:"erase",name:"Borracha",icon:Eraser}
];

export default function EssayDocumentViewer({source,marks,colors,labels,tool="navigate",criterionId=null,disabled=false,onTool,onMarks,onUndo,canUndo}:Props){
 const editable=!!onMarks;
 const documentCanvas=useRef<HTMLCanvasElement>(null), overlay=useRef<HTMLCanvasElement>(null);
 const [loaded,setLoaded]=useState<Loaded|null>(null);
 const [loading,setLoading]=useState(true),[rendering,setRendering]=useState(true),[error,setError]=useState("");
 const [page,setPage]=useState(1),[zoom,setZoom]=useState(100),[size,setSize]=useState({w:TEXT_WIDTH,h:TEXT_HEIGHT});
 const [live,setLive]=useState<Mark|null>(null);const active=useRef<Mark|null>(null);const pointer=useRef<number|null>(null);
 const [comment,setComment]=useState<{point:Point;page:number;criterionId:string|null;text:string}|null>(null);
 const [notice,setNotice]=useState("");
 const [exporting,setExporting]=useState(false);
 const sourceIdentity=source.kind==="text"?source.text:source.url.split("?")[0];
 useEffect(()=>{
  let alive=true;let task:PDFDocumentLoadingTask|undefined;let objectUrl:string|undefined;
  const abort=new AbortController();
  setLoading(true);setRendering(true);setError("");setLoaded(null);setPage(1);setComment(null);
  async function load(){
   try{
    if(source.kind==="text"){
     const ctx=document.createElement("canvas").getContext("2d");if(!ctx)throw new Error("Canvas indisponível neste navegador.");
     if(alive)setLoaded({kind:"text",pages:splitText(source.text,ctx)});
    }else{
     const response=await fetch(source.url,{signal:abort.signal});if(!response.ok)throw new Error("O arquivo não está disponível. Atualize a página para renovar o acesso.");
     const bytes=new Uint8Array(await response.arrayBuffer());if(!alive)return;
     const mime=response.headers.get("content-type")||"";
     if(mime.includes("pdf")||new TextDecoder().decode(bytes.slice(0,5))==="%PDF-"){
      const base="/pdfjs/5.4.624/";
      const moduleUrl=base+"pdf.min.mjs";
      const pdfjs=await import(/* webpackIgnore: true */ moduleUrl) as typeof import("pdfjs-dist");
      if(!alive)return;
      pdfjs.GlobalWorkerOptions.workerSrc=base+"pdf.worker.min.mjs";
      task=pdfjs.getDocument({data:bytes,isEvalSupported:false,useSystemFonts:true,enableXfa:false,cMapUrl:base+"cmaps/",cMapPacked:true,standardFontDataUrl:base+"standard_fonts/",wasmUrl:base+"wasm/"});
      const pdf=await task.promise;if(alive)setLoaded({kind:"pdf",pdf});else await task.destroy();
     }else{
      if(!mime.startsWith("image/")&&!(bytes[0]===0xff&&bytes[1]===0xd8)&&!(bytes[0]===0x89&&bytes[1]===0x50))throw new Error("O arquivo deve ser um PDF, JPG ou PNG.");
      const image=new Image();objectUrl=URL.createObjectURL(new Blob([bytes],{type:mime.startsWith("image/")?mime:bytes[0]===0xff?"image/jpeg":"image/png"}));image.src=objectUrl;
      await image.decode();if(alive)setLoaded({kind:"image",image});
     }
    }
   }catch(e){if(alive)setError(e instanceof Error?e.message:"Não foi possível abrir o documento.");}
   finally{if(alive)setLoading(false);}
  }
  void load();return()=>{alive=false;abort.abort();if(task)void task.destroy().catch(()=>{});if(objectUrl)URL.revokeObjectURL(objectUrl);};
 // The identity is the exact source, not the surrounding object created on re-render.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[source.kind,sourceIdentity]);

 const pages=loaded?.kind==="pdf"?loaded.pdf.numPages:loaded?.kind==="text"?loaded.pages.length:1;
 useEffect(()=>{
  if(!loaded||!documentCanvas.current)return;
  let alive=true;let renderTask:RenderTask|undefined;
  const canvas=documentCanvas.current;
  setRendering(true);setError("");
  async function render(){
   try{
    if(loaded?.kind==="pdf"){
     const p=await loaded.pdf.getPage(page);if(!alive)return;
     const original=p.getViewport({scale:1});const viewport=p.getViewport({scale:Math.min(2,1900/Math.max(original.width,original.height))});
     canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
     const ctx=canvas.getContext("2d");if(!ctx)throw new Error("Canvas indisponível.");
     renderTask=p.render({canvas,canvasContext:ctx,viewport,background:"white"});
     await renderTask.promise;
    }else if(loaded?.kind==="image"){
     const i=loaded.image,ratio=Math.min(1,2000/Math.max(i.naturalWidth,i.naturalHeight));canvas.width=Math.max(1,Math.round(i.naturalWidth*ratio));canvas.height=Math.max(1,Math.round(i.naturalHeight*ratio));
     const ctx=canvas.getContext("2d")!;ctx.fillStyle="white";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(i,0,0,canvas.width,canvas.height);
    }else if(loaded?.kind==="text"){
     canvas.width=TEXT_WIDTH;canvas.height=TEXT_HEIGHT;
     const ctx=canvas.getContext("2d")!;ctx.fillStyle="#fff";ctx.fillRect(0,0,TEXT_WIDTH,TEXT_HEIGHT);ctx.font="18px Arial, sans-serif";ctx.fillStyle="#17212c";ctx.textBaseline="top";
     loaded.pages[page-1]?.forEach((line,i)=>ctx.fillText(line,LEFT,TOP+i*LINE_HEIGHT));
    }
    if(alive)setSize({w:canvas.width,h:canvas.height});
   }catch(e){if(alive)setError(e instanceof Error?e.message:"Falha ao renderizar a página.");}
   finally{if(alive)setRendering(false);}
  }
  void render();return()=>{alive=false;renderTask?.cancel();};
 },[loaded,page]);

 const repaint=useCallback(()=>{
  const c=overlay.current;if(!c)return;
  const ctx=c.getContext("2d");if(!ctx)return;
  ctx.clearRect(0,0,c.width,c.height);
  let commentNumber=0;
  for(const mark of marks){if(mark.kind==="comment")commentNumber++;if(mark.page===page)drawMark(ctx,mark,markColor(mark,colors),c.width,c.height,commentNumber);}
  if(live?.page===page)drawMark(ctx,live,markColor(live,colors),c.width,c.height,0);
 },[marks,colors,page,live]);
 useEffect(()=>{repaint();},[repaint,size]);

 async function downloadAnnotated(){
  if(!loaded||exporting)return;
  if(pages>100){setNotice("Para arquivos com mais de 100 páginas, use a visualização na plataforma.");return;}
  setExporting(true);setNotice("");
  try{
   const {PDFDocument}=await import("pdf-lib");
   const output=await PDFDocument.create();
   const c=document.createElement("canvas");
   async function append(){
    const blob=await new Promise<Blob>((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(new Error("Não foi possível gerar a página.")),"image/jpeg",.92));
    const bitmap=await output.embedJpg(await blob.arrayBuffer());
    const pageWidth=595.28,pageHeight=pageWidth*c.height/c.width;
    const target=output.addPage([pageWidth,pageHeight]);target.drawImage(bitmap,{x:0,y:0,width:pageWidth,height:pageHeight});
   }
   function drawText(lines:string[]){
    c.width=TEXT_WIDTH;c.height=TEXT_HEIGHT;const ctx=c.getContext("2d")!;
    ctx.fillStyle="white";ctx.fillRect(0,0,c.width,c.height);ctx.font="18px Arial, sans-serif";ctx.fillStyle="#17212c";ctx.textBaseline="top";
    lines.forEach((line,i)=>ctx.fillText(line,LEFT,TOP+i*LINE_HEIGHT));
   }
   for(let p=1;p<=pages;p++){
    if(loaded.kind==="pdf"){
     const original=await loaded.pdf.getPage(p);const base=original.getViewport({scale:1});const viewport=original.getViewport({scale:Math.min(2,1900/Math.max(base.width,base.height))});
     c.width=Math.ceil(viewport.width);c.height=Math.ceil(viewport.height);await original.render({canvas:c,viewport,background:"white"}).promise;
    }else if(loaded.kind==="text"){drawText(loaded.pages[p-1]);}
    else{
     const image=loaded.image,ratio=Math.min(1,2000/Math.max(image.naturalWidth,image.naturalHeight));
     c.width=Math.max(1,Math.round(image.naturalWidth*ratio));c.height=Math.max(1,Math.round(image.naturalHeight*ratio));const ctx=c.getContext("2d")!;ctx.fillStyle="white";ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(image,0,0,c.width,c.height);
    }
    let number=0;for(const m of marks){if(m.kind==="comment")number++;if(m.page===p)drawMark(c.getContext("2d")!,m,markColor(m,colors),c.width,c.height,number);}
    await append();
   }
   const comments=marks.filter((m):m is Extract<Mark,{kind:"comment"}>=>m.kind==="comment");
   if(comments.length){
    const summary="COMENTÁRIOS DA CORREÇÃO\n\n"+comments.map((m,i)=>`${i+1}. Página ${m.page} · ${m.criterionId?labels[m.criterionId]||"Competência":"Geral"}\n${m.text}\n`).join("\n");
    for(const ls of splitText(summary,c.getContext("2d")!)){drawText(ls);await append();}
   }
   const bytes=await output.save();const url=URL.createObjectURL(new Blob([new Uint8Array(bytes)],{type:"application/pdf"}));
   const link=document.createElement("a");link.href=url;link.download="redacao-corrigida.pdf";document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
  }catch(e){setNotice(e instanceof Error?e.message:"Não foi possível gerar o PDF.");}
  finally{setExporting(false);}
 }
 function goToPage(next:number){setPage(Math.max(1,Math.min(pages,next)));setLive(null);active.current=null;pointer.current=null;setComment(null);}
 function canAdd(){
  if(marks.length>=MAX_MARKS){setNotice("Limite de marcações alcançado; remova alguma marcação.");return false;}
  if(marks.reduce((s,m)=>s+(m.kind==="comment"?0:m.points.length),0)>=MAX_POINTS){setNotice("Limite de pontos alcançado; remova traços mais longos.");return false;}
  return true;
 }
 function begin(event:ReactPointerEvent<HTMLCanvasElement>){
  if(!editable||disabled||rendering||tool==="navigate"||event.button!==0||pointer.current!==null)return;
  event.preventDefault();setNotice("");
  const point=pointOf(event);const rect=event.currentTarget.getBoundingClientRect();
  if(tool==="erase"){
   const found=marks.filter(m=>m.page===page).map(m=>({m,d:markDistance(m,point,rect.width,rect.height)})).filter(x=>x.d<=20).sort((a,b)=>a.d-b.d)[0];
   if(found)onMarks?.(marks.filter(m=>m.id!==found.m.id));return;
  }
  if(!canAdd())return;
  if(tool==="comment"){setComment({point,page,criterionId,text:""});return;}
  const mark:Mark={id:crypto.randomUUID(),page,criterionId,kind:tool==="highlight"?"highlight":"pen",points:[point]};
  active.current=mark;pointer.current=event.pointerId;event.currentTarget.setPointerCapture(event.pointerId);setLive(mark);
 }
 function move(event:ReactPointerEvent<HTMLCanvasElement>){
  const mark=active.current;if(pointer.current!==event.pointerId||!mark||mark.kind==="comment")return;
  event.preventDefault();const p=pointOf(event),last=mark.points.at(-1)!;
  if(mark.points.length>=2000||Math.hypot(last[0]-p[0],last[1]-p[1])<.001)return;
  const next={...mark,points:[...mark.points,p]};active.current=next;setLive(next);
 }
 function finish(event:ReactPointerEvent<HTMLCanvasElement>,cancelled=false){
  if(pointer.current!==event.pointerId)return;
  const mark=active.current;pointer.current=null;active.current=null;setLive(null);
  if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);
  if(!cancelled&&mark&&mark.kind!=="comment"){
   const remaining=MAX_POINTS-marks.reduce((s,m)=>s+(m.kind==="comment"?0:m.points.length),0);
   if(remaining>0)onMarks?.([...marks,{...mark,points:mark.points.slice(0,remaining)}]);
  }
 }
 const ready=!!loaded&&!loading&&!rendering&&!error;
 return <div className="rsa-digital-viewer min-w-0 space-y-3">
  <div className="flex flex-wrap items-center justify-between gap-2">
   <div className="flex items-center gap-2"><button type="button" aria-label="Página anterior" className={BUTTON} disabled={page<=1||rendering} onClick={()=>goToPage(page-1)}><ChevronLeft size={16}/></button><span className="whitespace-nowrap text-xs font-semibold tabular-nums text-[var(--rsa-text)]">{page} / {pages}</span><button type="button" aria-label="Próxima página" className={BUTTON} disabled={page>=pages||rendering} onClick={()=>goToPage(page+1)}><ChevronRight size={16}/></button></div>
   <div className="flex flex-wrap items-center gap-1"><button type="button" aria-label="Diminuir zoom" className={BUTTON} disabled={zoom<=75} onClick={()=>setZoom(z=>Math.max(75,z-25))}><Minus size={15}/></button><button type="button" className={BUTTON} onClick={()=>setZoom(100)} aria-label="Restaurar zoom">{zoom}%</button><button type="button" aria-label="Aumentar zoom" className={BUTTON} disabled={zoom>=200} onClick={()=>setZoom(z=>Math.min(200,z+25))}><Plus size={15}/></button>{source.kind==="file"&&<a className={BUTTON} href={source.url} target="_blank" rel="noreferrer"><Download size={15}/> Original</a>}<button type="button" className={BUTTON} disabled={!ready||exporting} onClick={()=>void downloadAnnotated()}><Download size={15}/>{exporting?"Gerando PDF...":"PDF corrigido"}</button></div>
  </div>
  {editable&&<div className="rounded-xl border border-[var(--rsa-line)] bg-[var(--rsa-surface-2)] p-2">
   <div className="flex flex-wrap gap-1.5">{TOOLS.map(({value,name,icon:Icon})=><button type="button" key={value} disabled={disabled||!ready} onClick={()=>{setComment(null);onTool?.(value);}} title={name} aria-pressed={tool===value} className={BUTTON+(tool===value?" rsa-action":"")}><Icon size={16}/><span>{name}</span></button>)}<button type="button" title="Desfazer última ação" disabled={disabled||!canUndo} onClick={onUndo} className={BUTTON}><RotateCcw size={16}/> Desfazer</button></div>
   <p className="mt-2 flex items-center gap-2 text-xs text-[var(--rsa-muted)]"><span className="h-3 w-3 rounded-full ring-1 ring-[var(--rsa-line)]" style={{backgroundColor:criterionId?colors[criterionId]:"#4b5563"}}/>{criterionId?labels[criterionId]||"Competência":"Anotações gerais"} · {tool==="navigate"?"Role ou amplie o documento.":tool==="comment"?"Toque no trecho para adicionar uma observação.":tool==="erase"?"Toque em uma marcação para apagá-la.":"Use o mouse ou a caneta do tablet."}</p>
  </div>}
  {comment&&<div className="space-y-2 rounded-xl border border-[var(--rsa-line)] bg-[var(--rsa-surface)] p-3"><label className="block text-xs font-semibold">Comentário na página {comment.page}<textarea autoFocus value={comment.text} onChange={e=>setComment({...comment,text:e.target.value})} maxLength={1000} rows={3} className="mt-2 w-full rounded-lg border border-[var(--rsa-line)] p-2 text-sm" placeholder="Escreva a orientação..."/></label><div className="flex gap-2"><button type="button" disabled={!comment.text.trim()||disabled} className={BUTTON+" rsa-action"} onClick={()=>{if(canAdd())onMarks?.([...marks,{id:crypto.randomUUID(),kind:"comment",page:comment.page,criterionId:comment.criterionId,point:comment.point,text:comment.text.trim()}]);setComment(null);}}>Adicionar comentário</button><button type="button" className={BUTTON} onClick={()=>setComment(null)}>Cancelar</button></div></div>}
  {notice&&<p role="status" className="text-xs text-[var(--rsa-warn)]">{notice}</p>}
  {error&&<div role="alert" className="rounded-xl bg-red-50 p-4 text-sm"><p>{error}</p><p className="mt-1 text-xs">Você ainda pode registrar notas e parecer sem marcar a folha.</p></div>}
  <div className="max-h-[76vh] min-h-48 overflow-auto rounded-xl border border-[var(--rsa-line)] bg-[var(--rsa-surface-2)] p-2 sm:p-3" aria-label="Área de visualização da redação">
   {(loading||rendering)&&!error&&<p className="p-6 text-center text-sm text-[var(--rsa-muted)]">Carregando documento...</p>}
   <div className="relative mx-auto shadow-sm" style={{width:zoom+"%",maxWidth:zoom===100?760:undefined,aspectRatio:size.w+"/"+size.h,display:ready?"block":"none",background:"#fff"}}>
    <canvas ref={documentCanvas} className="absolute inset-0 h-full w-full" aria-label={"Documento original, página "+page}/>
    <canvas ref={overlay} width={size.w} height={size.h} className="absolute inset-0 h-full w-full" aria-label={"Marcações na página "+page} style={{touchAction:editable&&tool!=="navigate"?"none":"auto",pointerEvents:editable&&tool!=="navigate"&&!disabled?"auto":"none",cursor:tool==="navigate"?"default":tool==="erase"?"cell":"crosshair"}}
     onPointerDown={begin} onPointerMove={move} onPointerUp={e=>finish(e)} onPointerCancel={e=>finish(e,true)} onLostPointerCapture={e=>finish(e,true)}/>
   </div>
  </div>
  {source.kind==="text"&&<details className="rounded-lg border border-[var(--rsa-line)] p-3 text-xs"><summary className="cursor-pointer font-semibold"><FileText size={14} className="mr-1 inline"/> Ler texto original sem marcações</summary><p className="mt-3 whitespace-pre-wrap break-words leading-6">{source.text}</p></details>}
  {marks.some(m=>m.kind==="comment")&&<section className="space-y-2"><h3 className="text-sm font-semibold">Comentários na folha</h3>{marks.filter((m):m is Extract<Mark,{kind:"comment"}>=>m.kind==="comment").map((m,i)=><article key={m.id} className="rounded-xl border border-[var(--rsa-line)] bg-[var(--rsa-surface)] p-3 text-sm"><div className="flex flex-wrap items-center gap-2"><button type="button" className="inline-flex items-center gap-1.5 font-semibold text-[var(--rsa-link)]" onClick={()=>goToPage(m.page)}><span className="inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold" style={{background:markColor(m,colors),color:"#fff"}}>{i+1}</span> Página {m.page}</button><span className="text-xs text-[var(--rsa-muted)]">{m.criterionId?labels[m.criterionId]||"Competência":"Geral"}</span>{editable&&<button type="button" disabled={disabled} onClick={()=>onMarks?.(marks.filter(x=>x.id!==m.id))} className="ml-auto text-xs font-semibold text-[var(--rsa-danger)]">Remover</button>}</div><p className="mt-2 whitespace-pre-wrap break-words">{m.text}</p></article>)}</section>}
 </div>;
}
