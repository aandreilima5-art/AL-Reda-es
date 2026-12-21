"use client";

import {useId,useState} from "react";
import {useRouter} from "next/navigation";
import {CalendarCheck,ChevronDown,Download,FileText} from "lucide-react";
import {archiveTheme,publishThemeWeekly} from "./actions";
import ThemePdfForm from "./theme-pdf-form";

type Theme={
 id:string;
 title:string;
 statement:string;
 instructions:string|null;
 status:string;
 support_pdf_name:string|null;
 answer_sheet_pdf_name:string|null;
};
export default function ThemeRow({theme,axisName,courseName,isCurrent}:{theme:Theme;axisName:string;courseName:string;isCurrent:boolean}){
 const [open,setOpen]=useState(false);
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState<{error:boolean;text:string}|null>(null);
 const panelId=useId();
 const router=useRouter();
 async function promote(){
  if(busy||isCurrent)return;
  setBusy(true);setMessage(null);
  try{
   const result=await publishThemeWeekly(theme.id);
   if(result.error){setMessage({error:true,text:result.error});return;}
   setMessage({error:false,text:"Tema publicado com sucesso."});
   router.refresh();
  }catch{
   setMessage({error:true,text:"Não foi possível promover o tema. Tente novamente."});
  }finally{setBusy(false);}
 }
 const files=[{kind:"support",title:"Textos de apoio",name:theme.support_pdf_name},{kind:"sheet",title:"Folha de redação",name:theme.answer_sheet_pdf_name}];
 return <article className="rounded-xl border border-white/10 bg-[#0b2033]">
  <div className="flex min-h-12 items-center gap-2 px-3 py-2 sm:gap-3">
   <button type="button" onClick={()=>setOpen(!open)} aria-expanded={open} aria-controls={panelId} className="flex min-w-0 flex-1 items-center gap-2 py-1 text-left text-sm font-semibold hover:text-[#8af5d2]">
    <span className="min-w-0 break-words">{theme.title}</span>
   </button>
   {theme.status==="published"?<button type="button" onClick={promote} disabled={busy||isCurrent} title={isCurrent?"Este tema está em destaque para seu público.":"Publicar como tema da semana por 7 dias"} className={"inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors "+(isCurrent?"bg-[#69f0c4]/10 text-[#69f0c4]":"bg-violet-400/15 text-violet-200 hover:bg-violet-400/25 disabled:opacity-60")}>
    <CalendarCheck size={14}/><span className="hidden sm:inline">{busy?"Promovendo…":isCurrent?"Tema semanal":"Promover a tema semanal"}</span><span className="sm:hidden">{busy?"Promovendo…":isCurrent?"Semanal":"Promover"}</span>
   </button>:<span className="shrink-0 text-xs text-slate-400">{theme.status==="archived"?"Arquivado":"Rascunho"}</span>}
   <button type="button" onClick={()=>setOpen(!open)} aria-label={open?"Fechar detalhes do tema":"Expandir detalhes do tema"} aria-expanded={open} aria-controls={panelId} className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-[#8af5d2]"><ChevronDown size={17} className={"transition-transform "+(open?"rotate-180":"")}/></button>
  </div>
  {message&&(message.error||!isCurrent)&&<p role={message.error?"alert":"status"} className={"px-3 pb-2 text-xs "+(message.error?"text-rose-300":"text-[#69f0c4]")}>{message.text}</p>}
  {open&&<div id={panelId} className="space-y-4 border-t border-white/10 p-4">
   <p className="text-xs text-slate-400">{axisName} · {courseName} · {theme.status==="published"?"Publicado":theme.status==="archived"?"Arquivado":"Rascunho"}</p>
   <div className="grid gap-2 sm:grid-cols-2">
    {files.map(file=><div key={file.kind} className="flex items-center gap-3 rounded-lg border border-white/10 bg-[#071827]/50 p-3">
     <FileText size={19} className="shrink-0 text-[#8af5d2]"/>
     <div className="min-w-0 flex-1"><p className="text-xs font-semibold">{file.title}</p><p className="mt-1 break-all text-xs text-slate-400">{file.name||"Nenhum PDF anexado"}</p></div>
     {file.name&&<a href={`/api/essay-theme-files/${theme.id}/${file.kind}`} download={file.name} className="flex shrink-0 items-center gap-1 rounded-md bg-[#20d6a0]/10 px-2 py-1.5 text-xs font-semibold text-[#8af5d2] hover:bg-[#20d6a0]/20"><Download size={14}/> Baixar</a>}
    </div>)}
   </div>
   <details className="rounded-lg border border-white/10 p-3"><summary className="cursor-pointer text-xs font-semibold text-[#8af5d2]">Adicionar, substituir ou remover PDFs</summary><ThemePdfForm existing={{id:theme.id,support_pdf_name:theme.support_pdf_name,answer_sheet_pdf_name:theme.answer_sheet_pdf_name}}/></details>
   <details className="rounded-lg border border-white/10 p-3"><summary className="cursor-pointer text-xs font-semibold text-slate-300">Ver proposta e orientações</summary><p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-slate-300">{theme.statement}</p>{theme.instructions&&<p className="mt-2 whitespace-pre-wrap break-words text-sm text-slate-400">{theme.instructions}</p>}</details>
   {theme.status!=="archived"&&<form action={archiveTheme}><input type="hidden" name="id" value={theme.id}/><button className="text-xs font-semibold text-amber-300">Arquivar tema</button></form>}
  </div>}
 </article>;
}
