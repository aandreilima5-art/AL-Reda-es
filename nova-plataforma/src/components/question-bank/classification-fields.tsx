"use client";

import {useRef,useState,useTransition} from "react";
import {Plus} from "lucide-react";
import {useRouter} from "next/navigation";
import {addQuestionTopic} from "@/app/profissional/questoes/actions";
import {type Catalog,type Draft,type Topic,field,secondary} from "@/lib/question-bank/types";
import {MONITORIA_AREAS} from "@/lib/monitoria/areas";

const key=(value:string)=>value.trim().toLocaleLowerCase("pt-BR");
const label="block space-y-1 text-sm font-medium";

export default function ClassificationFields({catalog,row,setRow}:{catalog:Catalog;row:Draft;setRow:(r:Draft)=>void}){
 const router=useRouter();
 const [added,setAdded]=useState<Topic[]>([]);
 const [creating,setCreating]=useState<"topic"|"subtopic"|null>(null);
 const [value,setValue]=useState("");
 const [message,setMessage]=useState("");
 const [pending,start]=useTransition();
 const latest=useRef({row,setRow});latest.current={row,setRow};
 const topics=[...new Map([...catalog.topics,...added].map(t=>[t.id,t])).values()].filter(t=>t.subject_id===row.subject_id);
 const selected=topics.find(t=>t.id===row.topic_id);
 const names=[...new Map(topics.map(t=>[key(t.name),t.name])).entries()].sort((a,b)=>a[1].localeCompare(b[1],"pt-BR"));
 const selectedKey=selected?key(selected.name):"";
 const parent=topics.find(t=>key(t.name)===selectedKey&&!t.subtopic);
 const subtopics=topics.filter(t=>key(t.name)===selectedKey&&t.subtopic).sort((a,b)=>a.subtopic.localeCompare(b.subtopic,"pt-BR"));
 const canCreate=!!row.subject_id&&(catalog.admin||!!catalog.topic_write_subject_ids?.includes(row.subject_id));
 const reset=()=>{setCreating(null);setValue("");setMessage("");};
 const create=()=>{
  const name=value.trim();if(!name||!creating)return;
  const subject=row.subject_id,mode=creating,topicName=mode==="topic"?name:selected?.name;
  if(!topicName)return;
  const fd=new FormData();fd.set("subject",subject);fd.set("name",topicName);fd.set("subtopic",mode==="subtopic"?name:"");
  setMessage("");
  start(async()=>{
   const result=await addQuestionTopic(fd);
   if("error" in result){setMessage(result.error);return;}
   setAdded(prev=>[...new Map([...prev,...result.topics].map(t=>[t.id,t])).values()]);
   if(latest.current.row.subject_id===subject)latest.current.setRow({...latest.current.row,topic_id:result.topicId});
   reset();router.refresh();
  });
 };
 const groups=MONITORIA_AREAS.map(a=>({label:a.label,subjects:catalog.subjects.filter(s=>s.monitoring_area===a.id)}));
 const other=catalog.subjects.filter(s=>!MONITORIA_AREAS.some(a=>a.id===s.monitoring_area));
 return <div className="space-y-2">
  <div className="grid gap-3 sm:grid-cols-3">
   <label className={label}>Disciplina<select className={field} required disabled={pending} value={row.subject_id} onChange={e=>{reset();setRow({...row,subject_id:e.target.value,topic_id:null});}}><option value="">Selecione</option>{groups.filter(g=>g.subjects.length).map(g=><optgroup key={g.label} label={g.label}>{g.subjects.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</optgroup>)}{other.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
   <div><label className={label}>Assunto<select className={field} disabled={pending||!row.subject_id} value={selectedKey} onChange={e=>{reset();const name=e.target.value;const target=topics.find(t=>key(t.name)===name&&!t.subtopic)||topics.find(t=>key(t.name)===name);setRow({...row,topic_id:target?.id||null});}}><option value="">Classificar na revisão</option>{names.map(([k,n])=><option key={k} value={k}>{n}</option>)}</select></label>{canCreate&&<button type="button" disabled={pending} onClick={()=>{setCreating("topic");setValue("");setMessage("");}} className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-[var(--rsa-link)]"><Plus size={14}/> Novo assunto</button>}</div>
   <div><label className={label}>Subassunto<select className={field} value={selected?.subtopic?selected.id:""} disabled={pending||!selectedKey} onChange={e=>setRow({...row,topic_id:e.target.value||parent?.id||null})}><option value="">Sem subassunto</option>{subtopics.map(t=><option key={t.id} value={t.id}>{t.subtopic}</option>)}</select></label>{canCreate&&selectedKey&&<button type="button" disabled={pending} onClick={()=>{setCreating("subtopic");setValue("");setMessage("");}} className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-[var(--rsa-link)]"><Plus size={14}/> Novo subassunto</button>}</div>
  </div>
  {creating&&<div className="rounded-xl border border-[var(--rsa-line)] p-3 space-y-2">
    <label className={label}>{creating==="topic"?"Novo assunto":"Novo subassunto de "+selected?.name}<input className={field} maxLength={140} value={value} disabled={pending} onChange={e=>setValue(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();create();}}} placeholder={creating==="topic"?"Ex.: Genética":"Ex.: Primeira Lei de Mendel"}/></label>
    <div className="flex gap-2"><button type="button" className="rsa-action rounded-lg px-3 py-2 text-xs font-bold disabled:opacity-50" disabled={pending||!value.trim()} onClick={create}>{pending?"Cadastrando…":"Cadastrar e selecionar"}</button><button type="button" className={secondary} disabled={pending} onClick={reset}>Cancelar</button></div>
    {message&&<p role="alert" className="text-xs text-[var(--rsa-danger)]">{message}</p>}
  </div>}
 </div>;
}
