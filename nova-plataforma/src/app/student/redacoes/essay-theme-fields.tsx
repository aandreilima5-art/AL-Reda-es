"use client";
import {useState} from "react";
import {BookOpen,CalendarDays,ChevronDown,FilePenLine} from "lucide-react";

import EssayThemeDownloads from "@/components/essay-theme-downloads";

export type WeeklyTopicMaterials={topic_id:string;prompt_id:string;support_pdf_name:string|null;answer_sheet_pdf_name:string|null};
export type WeeklyEssayTopic={id:string;title:string;body:string;course_id:string|null;starts_at:string;is_current:boolean;materials?:WeeklyTopicMaterials};
export type EssayCourse={course_id:string;courses:{id:string;title:string}|null};
const field="mt-2 w-full rounded-xl border border-[#dce4dc] bg-white px-4 py-3 text-sm";
const date=(value:string)=>new Date(value).toLocaleDateString("pt-BR",{timeZone:"America/Recife",day:"2-digit",month:"short",year:"numeric"});

export default function EssayThemeFields({topics,courses,topicsError}:{topics:WeeklyEssayTopic[];courses:EssayCourse[];topicsError:boolean}){
 const [selected,setSelected]=useState("");
 const [title,setTitle]=useState("");
 const [course,setCourse]=useState("");
 const current=topics.find(t=>t.is_current),recent=topics.filter(t=>!t.is_current).slice(0,3);
 const chosen=topics.find(t=>t.id===selected);
 const courseName=(id:string|null)=>id?courses.find(c=>c.course_id===id)?.courses?.title||"Curso específico":"Todos os alunos";
 function choose(id:string){
  const next=topics.find(t=>t.id===id);
  if(!title||title===chosen?.title.slice(0,160))setTitle(next?.title.slice(0,160)||"");
  if(next?.course_id)setCourse(next.course_id);
  else if(chosen?.course_id)setCourse("");
  setSelected(id);
 }
 return <div className="space-y-5">
  <fieldset className="rsa-essay-theme rounded-2xl border border-white/10 p-4 sm:p-5">
   <legend className="px-2 text-sm font-bold text-[#174638]">Escolha o tema</legend>
   <div className="grid gap-2 sm:grid-cols-2">
    <label className={"rsa-essay-theme-option flex cursor-pointer items-start gap-3 rounded-xl border p-4 "+(selected===""?"border-[#20d6a0] bg-[#20d6a0]/10":"border-white/15")}><input type="radio" name="weekly_topic_id" value="" checked={selected===""} onChange={()=>choose("")} className="mt-1 accent-[#174638]"/><span><span className="flex items-center gap-2 text-sm font-bold"><FilePenLine size={16}/>Tema avulso</span><span className="mt-1 block text-xs text-[#68756d]">Escreva sobre um tema de sua escolha.</span></span></label>
    {current?<label className={"rsa-essay-theme-option flex cursor-pointer items-start gap-3 rounded-xl border p-4 "+(selected===current.id?"border-[#20d6a0] bg-[#20d6a0]/10":"border-violet-400/35 bg-violet-400/5")}><input type="radio" name="weekly_topic_id" value={current.id} checked={selected===current.id} onChange={()=>choose(current.id)} className="mt-1 accent-[#174638]"/><span className="min-w-0"><span className="flex items-center gap-2 text-xs font-bold text-violet-300"><CalendarDays size={15}/>Tema da semana</span><span className="mt-1 block break-words font-semibold">{current.title}</span><span className="mt-1 block text-xs text-[#68756d]">{courseName(current.course_id)}</span></span></label>:<div className="rsa-essay-theme-option rounded-xl border border-dashed border-white/15 p-4"><div className="flex items-center gap-2 text-sm font-semibold"><CalendarDays size={16}/> Tema da semana</div><p className="mt-1 text-xs text-[#68756d]">{topicsError?"Não foi possível carregar o tema.":"Nenhum tema em destaque no momento."}</p></div>}
   </div>
   {recent.length>0?<div className="mt-4"><h3 className="text-xs font-semibold text-[#68756d]">Temas semanais recentes</h3><div className="mt-2 space-y-1.5">{recent.map(t=><label key={t.id} className={"rsa-essay-theme-option flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2.5 "+(selected===t.id?"border-[#20d6a0] bg-[#20d6a0]/10":"border-white/10")}><input type="radio" name="weekly_topic_id" value={t.id} checked={selected===t.id} onChange={()=>choose(t.id)} className="accent-[#174638]"/><span className="min-w-0 flex-1 text-sm font-medium">{t.title}</span><span className="shrink-0 text-[10px] text-[#68756d]">{date(t.starts_at)}</span></label>)}</div></div>:null}
   {chosen&&<details key={chosen.id} className="rsa-essay-theme-option mt-3 rounded-xl border border-white/10 p-3"><summary className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#69f0c4]"><BookOpen size={15}/> Ler proposta e textos de apoio <ChevronDown size={14}/></summary><p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6">{chosen.body}</p></details>}
   {chosen?.materials&&<EssayThemeDownloads themeId={chosen.materials.prompt_id} supportName={chosen.materials.support_pdf_name} sheetName={chosen.materials.answer_sheet_pdf_name}/>}
  </fieldset>
  <label className="block text-sm font-medium text-[#34483d]">Título da redação<input name="title" value={title} onChange={e=>setTitle(e.target.value)} required minLength={3} maxLength={160} placeholder="Ex.: Os desafios da educação no Brasil" className={field}/></label>
  <label className="block text-sm font-medium text-[#34483d]">Vincular a um curso (opcional)<select name="course_id" value={course} onChange={e=>setCourse(e.target.value)} className={field}>{chosen?.course_id?<option value={chosen.course_id}>{courseName(chosen.course_id)}</option>:<><option value="">Redação avulsa</option>{courses.filter(c=>c.courses).map(c=><option key={c.course_id} value={c.course_id}>{c.courses!.title}</option>)}</>}</select>{chosen?.course_id&&<span className="mt-1 block text-xs font-normal text-[#7b887f]">Curso vinculado ao tema escolhido.</span>}</label>
 </div>;
}
