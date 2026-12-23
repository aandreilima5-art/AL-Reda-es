"use client";

import {FileText,Search} from "lucide-react";
import Link from "next/link";
import {useMemo,useState} from "react";
import DisclosureSection from "./disclosure-section";
import MonitoringCriterionResults from "./monitoring-criterion-results";

type Feedback={title?:string|null;published?:boolean;score?:number|string|null;score_max?:number|string|null;rubric_snapshot?:{title?:string}|null;criterion_scores?:any;feedback?:string;improvements?:string;next_steps?:string;corrected_pdf_path?:string|null};
type HistoryNote={id:string;service:string;booking_id?:string|null;observations?:string;improvements?:string;next_steps?:string;created_at:string;monitoring_report?:boolean;score?:number|string|null;score_max?:number|string|null;author_name?:string|null;student_feedback?:Feedback|null};
type Encounter={id:string;starts_at:string;service:string;status:string};

const labels:Record<string,string>={admin:"Administração",mentorship:"Mentoria",essay:"Redação",simulado:"Simulados",lesson:"Aula particular",interactive:"Monitoria interativa"};
const date=(value:string)=>new Date(value).toLocaleString("pt-BR",{timeZone:"America/Recife",dateStyle:"short",timeStyle:"short"});
const number=(value:number|string)=>Number(value).toLocaleString("pt-BR",{maximumFractionDigits:2});
const normalize=(value:string)=>value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();

function TextRows({rows}:{rows:[string,string|null|undefined][]}){
 const visible=rows.filter(([,text])=>text?.trim());
 return visible.length?<div className="space-y-3">{visible.map(([label,text])=><div key={label}><p className="text-xs font-semibold text-[var(--rsa-muted)]">{label}</p><p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6">{text}</p></div>)}</div>:<p className="text-sm text-[var(--rsa-muted)]">Sem anotações.</p>;
}

export default function ProntuarioHistory({notes,encounters,studentId,editable,currentBooking}:{notes:HistoryNote[];encounters:Encounter[];studentId:string;editable:boolean;currentBooking?:string}){
 const [filter,setFilter]=useState("all");
 const [search,setSearch]=useState("");
 const encounterMap=useMemo(()=>new Map(encounters.map(e=>[e.id,e])),[encounters]);
 const count=(key:string)=>notes.filter(n=>key==="all"||(key==="monitoring"?n.monitoring_report:!n.monitoring_report)).length;
 const text=normalize(search.trim());
 const filtered=notes.filter(n=>(filter==="all"||(filter==="monitoring"?n.monitoring_report:!n.monitoring_report))&&(!text||normalize([n.student_feedback?.title,n.student_feedback?.rubric_snapshot?.title,n.author_name,n.monitoring_report?"Monitoria de redação":labels[n.service],date(encounterMap.get(n.booking_id||"")?.starts_at||n.created_at),n.student_feedback?.feedback,n.observations].filter(Boolean).join(" ")).includes(text)));
 return <section className="min-w-0 rounded-2xl border border-[var(--rsa-line)] bg-[var(--rsa-surface)] p-4 sm:p-5" aria-labelledby="historico-prontuario">
  <div className="flex flex-wrap items-center justify-between gap-2"><h2 id="historico-prontuario" className="text-lg font-semibold">Histórico de atendimentos</h2><span className="rounded-full bg-[var(--rsa-accent-soft)] px-3 py-1 text-xs font-medium">{notes.length} {notes.length===1?"registro":"registros"}</span></div>
  {notes.length>0&&<div className="mt-4 space-y-3"><div className="flex flex-wrap gap-1.5" aria-label="Filtrar histórico">{[["all","Todos"],["monitoring","Monitorias de redação"],["other","Outros registros"]].map(([key,label])=><button type="button" aria-pressed={filter===key} key={key} onClick={()=>setFilter(key)} className={"rounded-lg px-3 py-2 text-xs font-semibold transition-colors "+(filter===key?"bg-[var(--rsa-accent-soft)] text-[var(--rsa-text)]":"text-[var(--rsa-muted)] hover:bg-[var(--rsa-accent-soft)]")}>{label} · {count(key)}</button>)}</div>
   <label className="relative block"><Search aria-hidden="true" size={17} className="pointer-events-none absolute left-3 top-3 text-[var(--rsa-muted)]"/><span className="sr-only">Buscar no histórico</span><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Buscar tema, modelo, profissional ou data" className="w-full rounded-xl border border-[var(--rsa-line)] bg-[var(--rsa-bg)] py-2.5 pl-10 pr-3 text-sm"/></label></div>}
  <div className="mt-4 space-y-2.5">{filtered.map(n=>{
   const f=n.student_feedback,encounter=encounterMap.get(n.booking_id||""),when=encounter?.starts_at||n.created_at;
   const grade=f?.score??(!f?n.score:null),maximum=f?.score_max??(!f?n.score_max:null);
   const canEdit=n.monitoring_report&&n.booking_id&&(n.booking_id===currentBooking||editable)&&(encounter?.status==="recorded"||n.booking_id===currentBooking);
   return <DisclosureSection key={n.id} title={<span className="block break-words">{f?.title?.trim()||(n.monitoring_report?"Monitoria de redação":labels[n.service]||"Atendimento")}</span>}
    description={<span className="flex flex-wrap items-center gap-x-2 gap-y-1"><span>{date(when)}</span><span>·</span><span>{n.author_name||"Profissional"}</span>{f?.title&&n.monitoring_report&&<><span>·</span><span>Monitoria de redação</span></>}{f?.rubric_snapshot?.title&&<><span>·</span><span>{f.rubric_snapshot.title}</span></>}</span>}
    accessory={<div className="flex flex-wrap items-center justify-start gap-2 sm:justify-end">
     {f?.corrected_pdf_path&&<span title="PDF corrigido anexado" className="inline-flex items-center gap-1 text-xs text-[var(--rsa-muted)]"><FileText size={15} aria-hidden="true"/> PDF</span>}
     {grade!=null&&<span className="rounded-lg bg-[var(--rsa-bg)] px-2.5 py-1.5 text-sm font-bold tabular-nums">{number(grade)}{maximum!=null&&<span className="text-xs font-medium text-[var(--rsa-muted)]"> / {number(maximum)}</span>}</span>}
     {f&&<span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--rsa-accent-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--rsa-text)]"><span aria-hidden="true" className={"h-2 w-2 rounded-full "+(f.published?"bg-emerald-500":"bg-amber-500")}/>{f.published?"Publicada":"Rascunho"}</span>}
    </div>}>
    <div className="grid gap-3 lg:grid-cols-2">
     {f&&<section className="rounded-xl border border-emerald-600/25 p-3.5"><h3 className="mb-3 text-sm font-semibold">Devolutiva para o aluno</h3>
      <MonitoringCriterionResults rubric={f.rubric_snapshot} criteria={f.criterion_scores}/>
      <div className="mt-3"><TextRows rows={[["Parecer",f.feedback],["Pontos de melhoria",f.improvements],["Orientações",f.next_steps]]}/></div>
      {f.corrected_pdf_path&&<p className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-[var(--rsa-muted)]"><FileText size={14}/> PDF corrigido anexado</p>}
     </section>}
     <section className={"rounded-xl border border-[var(--rsa-line)] p-3.5 "+(!f?"lg:col-span-2":"")}><h3 className="mb-3 text-sm font-semibold">Anotações internas <span className="font-normal text-xs text-[var(--rsa-muted)]">· Apenas profissionais</span></h3><TextRows rows={[["Anotações",n.observations],["Pontos de melhoria",n.improvements],["Próximos passos",n.next_steps]]}/></section>
    </div>
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-[var(--rsa-muted)]">Registro salvo em {date(n.created_at)}</p>{canEdit&&<Link href={"/profissional/aluno/"+studentId+"?tab=prontuario&service=essay&booking="+n.booking_id+"&editar=1#registro"} className="rounded-lg bg-[var(--rsa-accent-soft)] px-3 py-2 text-xs font-semibold">Editar devolutiva</Link>}</div>
   </DisclosureSection>;
  })}{filtered.length===0&&<div className="rounded-xl border border-dashed border-[var(--rsa-line)] p-6 text-center text-sm text-[var(--rsa-muted)]">{notes.length?"Nenhum registro corresponde à busca.":"Ainda não há registros."}</div>}</div>
 </section>;
}
