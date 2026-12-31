"use client";
import {useEffect,useState} from "react";
import {createSupabaseBrowserClient} from "@/lib/supabase/client";
export default function TopicPicker({subject,field="title",defaultValue=""}:{subject:string|null;field?:string;defaultValue?:string}){
 const [value,setValue]=useState(defaultValue),[selected,setSelected]=useState<{id:string;label:string}|null>(null),[options,setOptions]=useState<{id:string;label:string}[]>([]),[open,setOpen]=useState(false);
 useEffect(()=>{setSelected(null);setOptions([]);},[subject]);
 useEffect(()=>{if(!subject||!value.trim()||selected?.label===value){setOptions([]);return;}let active=true;const t=setTimeout(async()=>{const {data}=await createSupabaseBrowserClient().rpc("monitoring_topic_suggestions",{p_subject:subject,p_search:value});if(active)setOptions(data||[]);},180);return()=>{active=false;clearTimeout(t);};},[subject,value,selected]);
 return <div className="relative text-sm"><label className="font-semibold">Assunto <span className="text-xs font-normal opacity-70">(opcional)</span><input autoComplete="off" name={field} maxLength={140} value={value} onFocus={()=>setOpen(true)} onBlur={()=>setTimeout(()=>setOpen(false),150)} onChange={e=>{setValue(e.target.value);setSelected(null);setOpen(true);}} placeholder="Ex.: Equação do segundo grau" className="mt-2 w-full rounded-xl border border-[var(--rsa-line)] bg-[var(--rsa-bg)] px-3 py-2.5"/></label><input type="hidden" name="topic_id" value={selected?.id||""}/>
 {open&&!!options.length&&<div className="absolute z-30 mt-1 max-h-52 w-full overflow-y-auto rounded-xl border border-[var(--rsa-line)] bg-[var(--rsa-surface)] shadow-lg">{options.map(o=><button type="button" key={o.id} onMouseDown={e=>e.preventDefault()} onClick={()=>{setSelected(o);setValue(o.label);setOpen(false);}} className="block w-full border-b border-[var(--rsa-line)] px-3 py-2 text-left text-sm last:border-0 hover:bg-[var(--rsa-surface-3)]">{o.label}</button>)}</div>}
 <p className="mt-1 text-xs opacity-70">{selected?"Vinculado ao banco de questões.":subject?"Digite livremente ou escolha uma sugestão do banco.":"Selecione a disciplina para ver sugestões."}</p></div>;
}
