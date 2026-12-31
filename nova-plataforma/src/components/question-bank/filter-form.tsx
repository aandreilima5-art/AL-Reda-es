"use client";
import Link from "next/link";
import {useState} from "react";
import {action,secondary,field,difficulties,kinds,type FilterOptionRow,type Filters} from "@/lib/question-bank/types";
import {filterKeys,filterValue,matchingRows,prefixFilters,validFilters,type FilterKey} from "@/lib/question-bank/filter-options";
const labels:Record<FilterKey,string>={subject:"Disciplina",topic_name:"Assunto",topic:"Subassunto",board:"Banca",exam:"Prova ou concurso",year:"Ano",difficulty:"Dificuldade",kind:"Tipo de questão"};
function optionLabel(row:FilterOptionRow,key:FilterKey){
 switch(key){
  case "subject":return row.subject_name;
  case "topic":return row.subtopic||"";
  case "difficulty":return difficulties[row.difficulty];
  case "kind":return kinds[row.kind];
  default:return filterValue(row,key);
 }
}
export default function QuestionFilterForm({rows,initial,root,tab,mode,status,statusLabels,error=false,compact=false}:{rows:FilterOptionRow[];initial:Filters;root:string;tab:string;mode?:string;status?:string;statusLabels?:Record<string,string>;error?:boolean;compact?:boolean}){
 const [selected,setSelected]=useState(initial);
 const [currentStatus,setStatus]=useState(status);
 const count=matchingRows(rows,selected,currentStatus).reduce((n,r)=>n+Number(r.question_count),0);
 function update(key:FilterKey,value:string){
  // Keep selections when they are compatible with the new parent.
  setSelected(prev=>{
   const next={...prev,[key]:value};
   if(key==="subject"){delete next.topic_name;delete next.topic;}
   if(key==="topic_name")delete next.topic;
   return validFilters(rows,next,currentStatus);
  });
 }
 return <form className="mt-4 space-y-3" action={root} method="get">
  <input type="hidden" name="tab" value={tab}/>
  {error&&<p role="alert" className="text-sm text-[var(--rsa-danger)]">Não foi possível carregar as opções dos filtros. Recarregue a página.</p>}
  <div className={compact?"grid gap-3 grid-cols-[repeat(auto-fit,minmax(min(100%,140px),1fr))]":"grid gap-3 sm:grid-cols-2 lg:grid-cols-4"}>
   {statusLabels&&<label className="text-xs font-medium">Situação<select name="status" className={field+" mt-1"} value={currentStatus||"all"} onChange={e=>{setStatus(e.target.value);setSelected(prev=>validFilters(rows,prev,e.target.value));}}>{Object.entries(statusLabels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>}
   {filterKeys.map(key=>{
    const candidates=matchingRows(rows,prefixFilters(selected,key),currentStatus);
    const options=new Map<string,string>();
    for(const row of candidates){const value=filterValue(row,key);if(value)options.set(value,key==="topic"&&!selected.subject?row.subject_name+" · "+(row.topic_name||"")+" / "+optionLabel(row,key):key==="topic"&&!selected.topic_name?(row.topic_name||"")+" / "+optionLabel(row,key):optionLabel(row,key));}
    const sorted=[...options].sort((a,b)=>key==="year"?Number(b[0])-Number(a[0]):a[1].localeCompare(b[1],"pt-BR"));
    return <label key={key} className="text-xs font-medium">{labels[key]}<select name={key} className={field+" mt-1"} value={selected[key]||""} onChange={e=>update(key,e.target.value)} disabled={!sorted.length||error}><option value="">{key==="subject"||key==="difficulty"?"Todas":"Todos"}</option>{sorted.map(([v,label])=><option key={v} value={v}>{label}</option>)}</select></label>;
   })}
   {tab==="resolver"&&<label className="text-xs font-medium">Situação<select name="mode" className={field+" mt-1"} defaultValue={mode||"all"}><option value="all">Todas</option><option value="new">Não respondidas</option><option value="correct">Já acertadas</option></select></label>}
  </div>
  <div className="flex flex-wrap items-center gap-2"><button className={action} disabled={error}>Aplicar filtros</button><Link className={secondary} href={root+"?tab="+tab}>Limpar</Link>{!error&&<span className="text-xs text-[var(--rsa-muted)]">{count} {count===1?"questão no acervo":"questões no acervo"}</span>}</div>
 </form>;
}
