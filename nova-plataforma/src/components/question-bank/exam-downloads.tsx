"use client";
import {useState} from "react";
import {Download} from "lucide-react";
import {getPrintExam} from "@/app/student/questoes/print-actions";
import type {PrintScope} from "@/lib/question-bank/print-types";
import {secondary} from "@/lib/question-bank/types";
export default function ExamDownloads({id,scope,cardOnly=false,disabled=false}:{id:string;scope:PrintScope;cardOnly?:boolean;disabled?:boolean}){
 const [busy,setBusy]=useState<"prova"|"cartao"|null>(null),[message,setMessage]=useState("");
 async function download(kind:"prova"|"cartao"){
  if(busy||disabled)return;setBusy(kind);setMessage("");
  try{
   const [result,pdf]=await Promise.all([getPrintExam(id,scope,kind==="cartao"),import("@/lib/question-bank/print-pdf")]);
   if("error" in result)throw Error(result.error);
   const bytes=kind==="prova"?await pdf.makeQuestionPdf(result.data):await pdf.makeAnswerPdf(result.data);
   const url=URL.createObjectURL(new Blob([new Uint8Array(bytes)],{type:"application/pdf"}));
   const link=document.createElement("a");link.href=url;link.download=pdf.printFilename(result.data.title,kind);document.body.appendChild(link);link.click();link.remove();window.setTimeout(()=>URL.revokeObjectURL(url),30000);
   setMessage(kind==="prova"?"Caderno PDF gerado.":"Cartão-resposta PDF gerado.");
  }catch(e){setMessage(e instanceof Error?e.message:"Não foi possível gerar o PDF. Tente novamente.");}
  finally{setBusy(null);}
 }
 return <div className="space-y-1"><div className="flex flex-wrap gap-2">
 {!cardOnly&&<button type="button" disabled={!!busy||disabled} onClick={()=>void download("prova")} className={secondary+" inline-flex items-center gap-1.5"}><Download size={15}/>{busy==="prova"?"Gerando prova…":"Baixar prova PDF"}</button>}
 <button type="button" disabled={!!busy||disabled} onClick={()=>void download("cartao")} className={secondary+" inline-flex items-center gap-1.5"}><Download size={15}/>{busy==="cartao"?"Gerando cartão…":"Cartão-resposta PDF"}</button>
 </div>{message&&<p role="status" className="text-xs text-[var(--rsa-muted)]">{message}</p>}</div>;
}
