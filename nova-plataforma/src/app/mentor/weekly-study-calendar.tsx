"use client";

import {useMemo,useState} from "react";
import {saveStudentWeeklySchedule} from "./actions";

type Item={id?:string;weekday:number;starts_at:string;ends_at:string;subject:string;activity?:string|null;notes?:string|null};
const DAYS=["Dom","Seg","Ter","Qua","Qui","Sex","Sáb"];
const TIMES=Array.from({length:34},(_,i)=>{const m=300+i*30;return String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0")});
const key=(weekday:number,time:string)=>weekday+"-"+time;

export default function WeeklyStudyCalendar({enrollmentId,initial}:{enrollmentId:string;initial:Item[]}){
 const [items,setItems]=useState<Item[]>(initial);
 const [selected,setSelected]=useState<string[]>([]);
 const [subject,setSubject]=useState("");
 const [activity,setActivity]=useState("");
 const [notes,setNotes]=useState("");
 const [saving,setSaving]=useState(false);
 const [message,setMessage]=useState("");
 const slots=useMemo(()=>{
  const map=new Map<string,Item>();
  for(const item of items){
   const start=item.starts_at.slice(0,5),end=item.ends_at.slice(0,5);
   const cursor=TIMES.indexOf(start);
   if(cursor<0)continue;
   const endIndex=TIMES.indexOf(end);
   const stop=endIndex<0?TIMES.length:endIndex;
   for(let i=cursor;i<stop;i++)map.set(key(item.weekday,TIMES[i]),item);
  }
  return map;
 },[items]);
 function toggle(day:number,time:string){
  const k=key(day,time),item=slots.get(k);
  if(item){setItems(current=>current.filter(x=>x!==item));setSelected(current=>current.filter(x=>x!==k));return;}
  setSelected(current=>current.includes(k)?current.filter(x=>x!==k):[...current,k]);
 }
 function apply(){
  if(!subject.trim()||!selected.length){setMessage("Selecione horários e informe a disciplina.");return;}
  const additions=selected.map(k=>{const [d,t]=k.split("-");const start=TIMES.indexOf(t);const end=TIMES[start+1]||"22:00";return {weekday:Number(d),starts_at:t,ends_at:end,subject:subject.trim(),activity:activity.trim()||null,notes:notes.trim()||null};});
  setItems(current=>[...current,...additions]);setSelected([]);setSubject("");setActivity("");setNotes("");setMessage("Atividades adicionadas ao rascunho. Salve o calendário para publicar.");
 }
 async function save(){
  setSaving(true);setMessage("");
  try{const result=await saveStudentWeeklySchedule(enrollmentId,JSON.stringify(items));setMessage(result.saved+" horário(s) salvos e publicados para o aluno.");setSelected([]);}
  catch(e){setMessage(e instanceof Error?e.message:"Não foi possível salvar o calendário.");}
  finally{setSaving(false);}
 }
 function clear(){setItems([]);setSelected([]);setMessage("Calendário limpo no rascunho. Salve para publicar a remoção.");}
 return <section className="mt-6 rounded-3xl border border-[#e0e6e1] bg-white p-5 shadow-sm sm:p-6">
  <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-wider text-[#64818a]">Planejamento semanal</p><h2 className="mt-1 text-xl font-bold">Horário de estudos do aluno</h2><p className="mt-1 text-sm text-[#718080]">Clique nas células de 30 minutos, preencha a atividade e salve tudo de uma vez.</p></div><span className="rounded-full bg-[#f0edfb] px-3 py-1.5 text-xs font-semibold text-[#7058a8]">05h às 22h</span></div>
  <div className="mt-4 overflow-x-auto rounded-xl border border-[#dfe6e0]"><table className="w-full min-w-[760px] border-collapse text-center text-xs"><thead><tr className="bg-[#526b50] text-white"><th className="sticky left-0 z-10 bg-[#526b50] px-3 py-3">Hora</th>{DAYS.map(d=><th key={d} className="px-2 py-3">{d}</th>)}</tr></thead><tbody>{TIMES.map((time,i)=><tr key={time} className={i%2===0?"bg-[#f2f5ef]":"bg-white"}><th className="sticky left-0 z-[1] border border-[#dce3dc] bg-[#e6ecdf] px-2 py-2 font-semibold text-[#526b50]">{time}</th>{DAYS.map((_,day)=>{const k=key(day,time),item=slots.get(k),active=selected.includes(k);return <td key={k} className="h-10 border border-[#dce3dc] p-0"><button type="button" onClick={()=>toggle(day,time)} aria-label={DAYS[day]+" "+time} className={"h-full w-full min-w-[78px] px-1 text-[10px] transition "+(active?"bg-[#d9c9f6] ring-2 ring-inset ring-[#8068b4]":item?"bg-[#dcebe4] text-[#315e49] hover:bg-[#c9e0d4]":"hover:bg-[#e8e2f6]")}>{item?<span className="line-clamp-2 font-semibold">{item.subject}</span>:active?"Selecionado":""}</button></td>})}</tr>)}</tbody></table></div>
  <div className="mt-4 rounded-2xl bg-[#f7f8f5] p-4"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-semibold">Adicionar atividade aos horários selecionados</p><span className="text-xs text-[#718080]">{selected.length} célula(s) selecionada(s)</span></div><div className="mt-3 grid gap-3 sm:grid-cols-3"><input value={subject} onChange={e=>setSubject(e.target.value)} maxLength={100} placeholder="Disciplina (obrigatório)" className="rounded-xl border border-[#dce3df] bg-white px-3 py-3 text-sm"/><input value={activity} onChange={e=>setActivity(e.target.value)} placeholder="Conteúdo ou atividade" className="rounded-xl border border-[#dce3df] bg-white px-3 py-3 text-sm"/><input value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Orientações (opcional)" className="rounded-xl border border-[#dce3df] bg-white px-3 py-3 text-sm"/></div><div className="mt-3 flex flex-wrap gap-2"><button type="button" onClick={apply} disabled={!selected.length} className="rounded-xl bg-[#8068b4] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-40">Aplicar aos selecionados</button><button type="button" onClick={()=>setSelected([])} className="rounded-xl border border-[#dce3df] px-4 py-2.5 text-sm font-semibold">Limpar seleção</button><button type="button" onClick={clear} className="rounded-xl border border-red-200 px-4 py-2.5 text-sm font-semibold text-red-700">Limpar calendário</button></div></div>
  <div className="mt-4 flex flex-wrap items-center justify-between gap-3"><p className="text-xs text-[#718080]">As alterações ficam em rascunho até salvar. O aluno verá a versão publicada na página Minha mentoria.</p><button type="button" onClick={save} disabled={saving} className="rounded-xl bg-[#376f7d] px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">{saving?"Salvando...":"Salvar calendário completo"}</button></div>
  {message?<p aria-live="polite" className="mt-3 rounded-lg bg-[#eef3ef] p-3 text-sm text-[#426b56]">{message}</p>:null}
 </section>;
}
