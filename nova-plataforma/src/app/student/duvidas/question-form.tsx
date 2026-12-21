"use client";
import { useRef,useState,type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { MonitoriaArea } from "@/lib/monitoria/areas";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

const field="mt-2 w-full rounded-xl border border-white/10 bg-[#0a2032] px-4 py-3 text-sm text-white focus:outline-none focus:border-[#20d6a0]";
const types:Record<string,string>={"application/pdf":"pdf","image/jpeg":"jpg","image/png":"png","image/webp":"webp"};
const fallback:Record<string,string>={pdf:"application/pdf",jpg:"image/jpeg",jpeg:"image/jpeg",png:"image/png",webp:"image/webp"};
export default function QuestionForm({subjects,compact=false,returnArea,questionValue,onQuestionChange}:{subjects:{id:string;name:string}[];compact?:boolean;returnArea?:MonitoriaArea;questionValue?:string;onQuestionChange?:(value:string)=>void}) {
  const router=useRouter(),inFlight=useRef(false);
  const [expanded,setExpanded]=useState(!compact);
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[fileName,setFileName]=useState("");
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(inFlight.current)return;
    const form=event.currentTarget,data=new FormData(form);
    const subject=String(data.get("subject_id")||""),title=String(data.get("title")||"").trim(),question=String(data.get("question")||"").trim();
    const file=data.get("attachment");
    const hasFile=file instanceof File&&file.size>0;
    let mime="",extension="";
    if(hasFile){
      mime=file.type||fallback[file.name.split(".").pop()?.toLowerCase()||""]||"";
      extension=types[mime]||"";
      if(!extension){setError("Selecione um PDF ou uma imagem JPG, PNG ou WEBP.");return;}
      if(file.size>10*1024*1024){setError("O tamanho máximo do anexo é 10 MB.");return;}
    }
    if(!subject||title.length<3||title.length>140||question.length<10||question.length>5000){setError("Confira o assunto e a descrição da dúvida.");return;}
    inFlight.current=true;setBusy(true);setError("");
    let uploadedPath:string|null=null;
    try{
      const s=createSupabaseBrowserClient();
      const {data:{user}}=await s.auth.getUser();
      if(!user){router.replace("/login");return;}
      if(hasFile){
        const path=user.id+"/"+crypto.randomUUID()+"."+extension;
        const {error:uploadError}=await s.storage.from("student-general-questions").upload(path,file,{contentType:mime,upsert:false});
        if(uploadError){setError("Não foi possível enviar o arquivo. Confira o formato e tente novamente.");return;}
        uploadedPath=path;
      }
      const payload={discipline_id:subject,question_title:title,question_body:question};
      const result=uploadedPath&&hasFile
        ? await s.rpc("submit_general_question_with_attachment",{...payload,file_path:uploadedPath,file_name:file.name.trim().slice(0,180)||"Anexo"})
        : await s.rpc("submit_general_question",payload);
      if(result.error){
        if(uploadedPath)await s.storage.from("student-general-questions").remove([uploadedPath]);
        setError("Não foi possível registrar a dúvida. Confira a disciplina e tente novamente.");
        return;
      }
      form.reset();onQuestionChange?.("");setFileName("");router.replace(returnArea?"/student/monitoria-interativa?area="+returnArea+"&doubtSent=1#central":"/student/duvidas?sent=1");router.refresh();
    }catch{
      if(uploadedPath){try{await createSupabaseBrowserClient().storage.from("student-general-questions").remove([uploadedPath]);}catch{}}
      setError("Não foi possível concluir o envio. Confira sua conexão e tente novamente.");
    }finally{inFlight.current=false;setBusy(false);}
  }
  const subjectField=<label className="text-sm font-semibold text-slate-300">Disciplina<select name="subject_id" required defaultValue="" disabled={!subjects.length||busy} className={field}><option value="" disabled>Selecione a disciplina</option>{subjects.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label>;
  const titleField=<label className="text-sm font-semibold text-slate-300">Assunto<input name="title" required minLength={3} maxLength={140} placeholder="Ex.: Equações de segundo grau" className={field}/><span className="mt-1 block text-xs font-normal text-slate-400">Informe o assunto específico da matéria.</span></label>;
  const attachmentField=<div className="rounded-2xl border border-dashed border-[#20d6a0]/35 bg-[#20d6a0]/5 p-4">
    <label className="block text-sm font-bold text-[#69f0c4]">Anexar foto ou PDF <span className="font-normal text-slate-400">(opcional)</span><input name="attachment" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp" disabled={busy} onChange={ev=>setFileName(ev.currentTarget.files?.[0]?.name||"")} className="mt-3 block w-full text-sm text-slate-300 file:mr-3 file:rounded-xl file:border-0 file:bg-[#20d6a0]/15 file:px-4 file:py-2 file:font-bold file:text-[#69f0c4]"/></label>
    <p className="mt-2 break-all text-xs text-slate-400">{fileName||"PDF, JPG, PNG ou WEBP · até 10 MB."}</p>
  </div>;
  return <form onSubmit={submit} className={compact?"grid gap-3":"mt-4 grid gap-4"}>
    {!compact?<>{subjectField}{titleField}</>:null}
    <label className="text-sm font-semibold text-slate-300">{compact?"O que você não entendeu?":"Sua dúvida"}
      <textarea name="question" value={questionValue} onChange={onQuestionChange?e=>onQuestionChange(e.target.value):undefined} required minLength={10} maxLength={5000} rows={compact&&!expanded?3:5} onFocus={()=>{if(compact)setExpanded(true)}} placeholder={compact?"Digite sua dúvida aqui…":"Descreva o ponto em que encontrou dificuldade."} className={field+" resize-y"}/>
    </label>
    {compact&&!expanded?<div className="flex flex-wrap items-center justify-between gap-3"><p className="text-xs text-slate-400">Você também pode enviar uma foto da questão ou um PDF.</p><button type="button" onClick={()=>setExpanded(true)} className="rounded-xl bg-[#20d6a0] px-4 py-2.5 text-sm font-bold text-[#08283a]">Continuar</button></div>:null}
    {compact&&expanded?<div className="grid gap-3 sm:grid-cols-2">{subjectField}{titleField}</div>:null}
    {expanded?attachmentField:null}
    {!subjects.length?<p className="rounded-xl border border-amber-300/20 bg-amber-300/10 p-3 text-xs text-amber-200">Nenhuma disciplina tem monitores disponíveis no momento. Você poderá enviar a dúvida quando um monitor for habilitado.</p>:null}
    {error?<p role="alert" className="rounded-xl bg-red-500/15 p-3 text-sm text-red-200">{error}</p>:null}
    {expanded?<div><button disabled={busy||!subjects.length} className="rounded-xl bg-[#20d6a0] px-5 py-3 text-sm font-bold text-[#08283a] hover:bg-[#69f0c4] disabled:opacity-50">{busy?"Enviando…":"Enviar dúvida"}</button></div>:null}
  </form>;
}