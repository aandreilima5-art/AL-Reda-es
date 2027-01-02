"use client";
import {useRef,useState,type FormEvent} from "react";
import {useRouter} from "next/navigation";
import type {MonitoriaArea} from "@/lib/monitoria/areas";
import {submitGeneralQuestionWithMedia} from "./actions";
import MediaComposer from "@/components/monitoria/media-composer";
import TopicPicker from "@/components/monitoria/topic-picker";
const field="mt-2 w-full rounded-xl border border-[var(--rsa-line)] bg-[var(--rsa-bg)] px-4 py-3 text-sm";
export default function QuestionForm({subjects,compact=false,returnArea,questionValue,onQuestionChange,initialSubject="",lessonContext,onSent}:{subjects:{id:string;name:string}[];compact?:boolean;returnArea?:MonitoriaArea;questionValue?:string;onQuestionChange?:(value:string)=>void;initialSubject?:string;lessonContext?:string;onSent?:()=>void}){
 const router=useRouter(),inFlight=useRef(false);
 const [expanded,setExpanded]=useState(!compact),[busy,setBusy]=useState(false),[uploading,setUploading]=useState(false),[error,setError]=useState(""),[subject,setSubject]=useState(initialSubject),[version,setVersion]=useState(0);
 const context=lessonContext?lessonContext.trim().slice(0,600)+"\n\n":"";
 const maxQuestionLength=5000-context.length;
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(inFlight.current||uploading)return;
  const data=new FormData(event.currentTarget),question=String(data.get("question")||"").trim(),media=JSON.parse(String(data.get("media")||"[]"));
  if(!subject||question.length>maxQuestionLength||(!media.length&&question.length<10)){setError("Selecione a disciplina e escreva a dúvida ou anexe um áudio/arquivo.");return;}
  inFlight.current=true;setBusy(true);setError("");
  try{const result=await submitGeneralQuestionWithMedia({p_subject:subject,p_topic:String(data.get("topic_id")||"")||null,p_title:String(data.get("title")||""),p_question:context?(context+(question.length>=10?question:question?question+" (anexo)":"Dúvida em áudio ou anexo.")):question,p_media:media});
   if("error" in result){setError(result.error);return;}
   onQuestionChange?.("");setSubject(initialSubject);setVersion(v=>v+1);
   if(onSent){onSent();return;}
   router.replace(returnArea?"/student/monitoria-interativa?area="+returnArea+"&doubtSent=1#central":"/student/duvidas?sent=1");router.refresh();
  }catch{setError("Não foi possível concluir o envio.");}finally{inFlight.current=false;setBusy(false);}
 }
 return <form onSubmit={submit} className="mt-4 grid gap-3" key={version}>
  {expanded&&<><label className="text-sm font-semibold">Disciplina<select name="subject_id" required value={subject} onChange={e=>setSubject(e.target.value)} className={field}><option value="">Selecione a disciplina</option>{subjects.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label><TopicPicker subject={subject}/></>}
  <label className="text-sm font-semibold">Sua dúvida<textarea name="question" value={questionValue} onChange={onQuestionChange?e=>onQuestionChange(e.target.value):undefined} onFocus={()=>setExpanded(true)} maxLength={maxQuestionLength} rows={expanded?4:3} placeholder="Escreva aqui ou envie áudio/arquivo" className={field}/></label>
  {expanded?<><MediaComposer onBusy={setUploading} disabled={busy}/><button disabled={busy||uploading||!subjects.length} className={"rounded-xl px-5 py-3 text-sm font-bold disabled:opacity-50 "+(lessonContext?"rsa-action":"bg-[#20d6a0] text-[#08283a]")}>{busy?"Enviando…":"Enviar dúvida"}</button></>:<button type="button" onClick={()=>setExpanded(true)} className="rounded-xl bg-[#20d6a0] px-4 py-2 text-sm font-bold text-[#08283a]">Continuar ou anexar áudio/arquivo</button>}
  {error&&<p role="alert" className="text-sm text-red-500">{error}</p>}
 </form>;
}
