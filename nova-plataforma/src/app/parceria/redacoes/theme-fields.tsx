"use client";
import {useState} from "react";
import EssayThemeDownloads from "@/components/essay-theme-downloads";
import type {WeeklyEssayTopic} from "@/app/student/redacoes/essay-theme-fields";

type InstitutionalTheme={id:string;title:string;description:string};
const field="mt-2 w-full rounded-xl border border-[var(--rsa-line)] bg-[var(--rsa-surface)] p-3 text-sm";
export default function PartnerEssayThemeFields({weekly,institutional,initialWeekly,initialInstitutional}:{weekly:WeeklyEssayTopic[];institutional:InstitutionalTheme[];initialWeekly?:string;initialInstitutional?:string}){
 const [selection,setSelection]=useState(()=>weekly.some(t=>t.id===initialWeekly)?"weekly:"+initialWeekly:institutional.some(t=>t.id===initialInstitutional)?"institutional:"+initialInstitutional:"");
 const current=weekly.find(t=>selection==="weekly:"+t.id);
 const own=institutional.find(t=>selection==="institutional:"+t.id);
 const [title,setTitle]=useState(()=>(current?.title||own?.title||"").slice(0,160));
 function choose(value:string){
  const next=weekly.find(t=>value==="weekly:"+t.id)||institutional.find(t=>value==="institutional:"+t.id);
  if(!title||title===(current?.title||own?.title||"").slice(0,160))setTitle((next?.title||"").slice(0,160));
  setSelection(value);
 }
 return <div className="space-y-4">
  <label className="block text-sm font-medium">Escolha o tema<select className={field} value={selection} onChange={e=>choose(e.target.value)}><option value="">Tema avulso</option>{weekly.length>0&&<optgroup label="Temas semanais da Redações S.A.">{weekly.map(t=><option key={t.id} value={"weekly:"+t.id}>{t.is_current?"Tema da semana · ":""}{t.title}</option>)}</optgroup>}{institutional.length>0&&<optgroup label="Temas da instituição">{institutional.map(t=><option key={t.id} value={"institutional:"+t.id}>{t.title}</option>)}</optgroup>}</select></label>
  <input type="hidden" name="weekly_topic_id" value={current?.id||""}/>
  <input type="hidden" name="partner_theme_id" value={own?.id||""}/>
  {(current||own)&&<details key={selection} open className="rounded-xl border border-[var(--rsa-line)] p-3"><summary className="cursor-pointer text-sm font-semibold">Proposta de redação</summary><p className="mt-2 whitespace-pre-wrap break-words text-sm opacity-80">{current?.body||own?.description}</p>{current?.materials&&<EssayThemeDownloads themeId={current.materials.prompt_id} supportName={current.materials.support_pdf_name} sheetName={current.materials.answer_sheet_pdf_name}/>}</details>}
  <label className="block text-sm font-medium">Título da redação<input className={field} name="title" required minLength={3} maxLength={160} value={title} onChange={e=>setTitle(e.target.value)}/></label>
 </div>;
}
