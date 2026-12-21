"use client";

import {useState,type FormEvent,type ReactNode} from "react";
import {useRouter} from "next/navigation";
import {createSupabaseBrowserClient} from "@/lib/supabase/client";
import {saveTheme,saveThemePdfs} from "./actions";

type Existing={id:string;support_pdf_name:string|null;answer_sheet_pdf_name:string|null};
const fields=[{kind:"support",label:"Textos de apoio",path:"support_pdf_path",name:"support_pdf_name",input:"support_file"},{kind:"sheet",label:"Folha de redação",path:"answer_sheet_pdf_path",name:"answer_sheet_pdf_name",input:"sheet_file"}] as const;
export default function ThemePdfForm({existing,children}:{existing?:Existing;children?:ReactNode}){
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState<{text:string;error:boolean}|null>(null);
 const router=useRouter();
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(busy)return;
  const form=event.currentTarget;
  const data=new FormData(form);
  const uploaded:string[]=[];
  setBusy(true);setMessage(null);
  let supabase:ReturnType<typeof createSupabaseBrowserClient>|undefined;
  let saved=false;
  try{
   supabase=createSupabaseBrowserClient();
   const {data:{user}}=await supabase.auth.getUser();
   if(!user)throw new Error("Sua sessão expirou. Entre novamente.");
   for(const field of fields){
    const file=data.get(field.input);
    data.delete(field.input);
    if(!(file instanceof File)||!file.size)continue;
    if(!/\.pdf$/i.test(file.name)||file.size>20*1024*1024||await file.slice(0,5).text()!=="%PDF-")throw new Error(field.label+": selecione um PDF válido de até 20 MB.");
    const path=user.id+"/"+crypto.randomUUID()+".pdf";
    const cleaned=file.name.replace(/[\x00-\x1f\x7f/\\]/g,"_");
    const name=(cleaned.length>180?cleaned.slice(0,176)+".pdf":cleaned);
    const {error}=await supabase.storage.from("essay-theme-pdfs").upload(path,file,{contentType:"application/pdf",upsert:false});
    if(error)throw new Error(field.label+": "+error.message);
    uploaded.push(path);
    data.set(field.path,path);data.set(field.name,name);
    data.delete("remove_"+field.kind);
   }
   const result=await (existing?saveThemePdfs(data):saveTheme(data));
   if(result.error)throw new Error(result.error);
   saved=true;form.reset();setMessage({text:existing?"Arquivos atualizados.":"Tema cadastrado com sucesso.",error:false});router.refresh();
  }catch(e){
   if(!saved&&supabase&&uploaded.length)try{await supabase.storage.from("essay-theme-pdfs").remove(uploaded);}catch{/* referenced files are protected by storage policy */}
   setMessage({text:e instanceof Error?e.message:"Não foi possível salvar. Tente novamente.",error:true});
  }finally{setBusy(false);}
 }
 return <form onSubmit={submit} className="mt-4 space-y-3">
  <fieldset disabled={busy} className="space-y-3">
    {existing?<input type="hidden" name="id" value={existing.id}/>:children}
    <div className="rounded-xl border border-white/10 bg-[#071827]/50 p-4 space-y-4">
     <p className="text-sm font-semibold">Arquivos para download</p>
     <p className="text-xs text-slate-400">Opcionais · PDF de até 20 MB por arquivo.</p>
     {fields.map(field=>{
      const current=existing?.[field.name];
      return <div key={field.kind} className="space-y-1.5">
       <label className="block text-sm font-medium">{field.label} (PDF)
        <input type="file" name={field.input} accept=".pdf,application/pdf" className="mt-2 block w-full rounded-lg border border-white/10 px-3 py-2 text-xs file:mr-3 file:rounded-md file:border-0 file:bg-white/10 file:px-3 file:py-2 file:text-sm file:text-slate-100"/>
       </label>
       {current&&<div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400"><span className="break-all">Atual: {current}</span><label className="flex items-center gap-1.5"><input type="checkbox" name={"remove_"+field.kind}/>Remover arquivo</label></div>}
      </div>;
     })}
    </div>
    <button className="rounded-xl bg-[#69f0c4] px-4 py-3 text-sm font-bold text-[#092033] disabled:opacity-60" disabled={busy}>{busy?"Salvando arquivos…":existing?"Salvar alterações nos PDFs":"Salvar tema no banco"}</button>
  </fieldset>
  {message&&<p role={message.error?"alert":"status"} className={"text-sm "+(message.error?"text-rose-300":"text-[#69f0c4]")}>{message.text}</p>}
 </form>;
}
