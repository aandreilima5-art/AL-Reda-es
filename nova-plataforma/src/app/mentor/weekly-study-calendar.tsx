"use client";

import {useMemo,useState} from "react";
import {saveStudentWeeklySchedule,saveStudentDailyTasks} from "./actions";

type Item={id?:string;weekday:number;starts_at:string;ends_at:string;subject:string;activity?:string|null;notes?:string|null};
type DailyTask={id?:string;weekday:number;title:string;details?:string|null;status?:string;time_period?:string};
type MissedTask={id:string;due_day:string;title:string;details?:string|null;time_period?:string};
const periods:Record<string,string>={anytime:"Qualquer horário",morning:"Manhã",afternoon:"Tarde",evening:"Noite"};
const DAYS=["Dom","Seg","Ter","Qua","Qui","Sex","Sáb"];
const TIMES=Array.from({length:34},(_,i)=>{const m=300+i*30;return String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0")});
const key=(weekday:number,time:string)=>weekday+"-"+time;

export default function WeeklyStudyCalendar({enrollmentId,initial,initialTasks=[],missedTasks=[]}:{enrollmentId:string;initial:Item[];initialTasks?:DailyTask[];missedTasks?:MissedTask[]}){
 const [items,setItems]=useState<Item[]>(initial);
 const [tasks,setTasks]=useState<DailyTask[]>(initialTasks);
 const [taskDay,setTaskDay]=useState(1);
 const [period,setPeriod]=useState("anytime");
 const [taskTitle,setTaskTitle]=useState("");
 const [taskDetails,setTaskDetails]=useState("");
 const [selected,setSelected]=useState<string[]>([]);
 const [subject,setSubject]=useState("");
 const [activity,setActivity]=useState("");
 const [notes,setNotes]=useState("");
 const [saving,setSaving]=useState(false);
 const [savingTasks,setSavingTasks]=useState(false);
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
 function addDailyTask(){if(!taskTitle.trim()){setMessage("Escreva a atividade que deseja direcionar ao aluno.");return;}setTasks(current=>[...current,{weekday:taskDay,title:taskTitle.trim(),details:taskDetails.trim()||null,time_period:period}]);setTaskTitle("");setTaskDetails("");setMessage("Atividade adicionada ao rascunho. Salve as atividades para publicar.");}
 async function saveTasks(){setSavingTasks(true);setMessage("");try{const result=await saveStudentDailyTasks(enrollmentId,JSON.stringify(tasks));setTasks(result.tasks);setMessage("Compromissos atualizados.");}catch(e){setMessage(e instanceof Error?e.message:"Não foi possível salvar as atividades.");}finally{setSavingTasks(false);}}

 return <section className="rsa-work-panel mt-6 rounded-3xl border border-[#e0e6e1] bg-white p-5 shadow-sm sm:p-6">
  <h2 className="text-xl font-bold">Planejamento semanal</h2>
  <div className="rsa-work-panel mt-6 rounded-2xl border border-[#e3def1] bg-[#faf9ff] p-4 sm:p-5">
   <p className="text-xs font-bold uppercase tracking-wider text-[#8068b4]">Tarefas fora do horário fixo</p><h3 className="mt-1 text-lg font-bold text-[#344361]">Compromissos semanais</h3><p className="mt-1 text-sm text-[#77839a]">Os compromissos se repetem toda semana até você alterá-los. O aluno marca o que cumpriu e as pendências de semanas encerradas ficam registradas.</p>
   <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-[130px_130px_1fr_1fr_auto]">
    <select value={taskDay} onChange={e=>setTaskDay(Number(e.target.value))} className="rounded-xl border border-[#dce3df] bg-white px-3 py-3 text-sm">{["Domingo","Segunda-feira","Terça-feira","Quarta-feira","Quinta-feira","Sexta-feira","Sábado"].map((d,i)=><option key={d} value={i}>{d}</option>)}</select>
    <select aria-label="Turno" value={period} onChange={e=>setPeriod(e.target.value)} className="rounded-xl border px-3 py-3 text-sm">{Object.entries(periods).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>
    <input value={taskTitle} onChange={e=>setTaskTitle(e.target.value)} maxLength={240} placeholder="Ex.: Resolver 30 questões de Biologia" className="rounded-xl border border-[#dce3df] bg-white px-3 py-3 text-sm"/>
    <input value={taskDetails} onChange={e=>setTaskDetails(e.target.value)} placeholder="Detalhes ou orientação (opcional)" className="rounded-xl border border-[#dce3df] bg-white px-3 py-3 text-sm"/>
    <button type="button" onClick={addDailyTask} className="rounded-xl bg-[#8068b4] px-4 py-3 text-sm font-semibold text-white">Adicionar</button>
   </div>
   <div className="mt-4 grid gap-2 sm:grid-cols-2">{["Domingo","Segunda","Terça","Quarta","Quinta","Sexta","Sábado"].map((day,i)=><div key={day} className="rounded-xl border border-[#e7e3f0] bg-white p-3"><p className="text-sm font-bold text-[#4b4565]">{day}</p><div className="mt-2 space-y-2">{tasks.map((t,index)=>t.weekday===i?<div key={t.id||index} className="flex items-start justify-between gap-2 rounded-lg bg-[#f7f5fc] p-2.5"><div className="min-w-0"><p className="text-sm font-semibold text-[#344361]">{t.title}</p><p className="text-xs">{periods[t.time_period||"anytime"]} · {t.id?(t.status==="completed"?"Cumprido nesta semana":"Pendente"):"Rascunho"}</p>{t.details?<p className="mt-1 text-xs text-[#7b879d]">{t.details}</p>:null}</div><button type="button" onClick={()=>setTasks(current=>current.filter((_,n)=>n!==index))} aria-label="Remover atividade" className="rounded-md px-2 text-sm text-red-500 hover:bg-red-50">×</button></div>:null)}{!tasks.some(t=>t.weekday===i)?<p className="text-xs text-[#98a0b0]">Nenhuma atividade extra.</p>:null}</div></div>)}</div>
   <div className="mt-4 flex flex-wrap items-center justify-between gap-3"><p className="text-xs text-[#77839a]">As atividades são independentes dos horários fixos e aparecerão no dia correspondente na página do aluno.</p><button type="button" onClick={saveTasks} disabled={savingTasks} className="rounded-xl bg-[#51447d] px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">{savingTasks?"Publicando...":"Salvar compromissos"}</button></div>
  </div>
  <details className="rsa-work-panel mt-5 rounded-xl border p-4"><summary className="cursor-pointer font-semibold">Pendências de semanas anteriores ({missedTasks.length}{missedTasks.length===100?"+":""})</summary><div className="mt-4 space-y-2">{missedTasks.length?missedTasks.map(t=><div key={t.id} className="rsa-work-inset rounded-lg border p-3"><p className="text-xs">{new Date(t.due_day+"T12:00:00-03:00").toLocaleDateString("pt-BR",{timeZone:"America/Recife",weekday:"long",day:"2-digit",month:"2-digit",year:"numeric"})} · {periods[t.time_period||"anytime"]}</p><h4 className="mt-1 text-sm font-semibold">{t.title}</h4>{t.details&&<p className="text-xs">{t.details}</p>}</div>):<p className="text-sm">Nenhum compromisso não cumprido registrado.</p>}</div></details>
  <details className="rsa-work-panel mt-5 rounded-xl border p-3 sm:p-4"><summary className="cursor-pointer font-semibold">Editar grade de horários de estudo</summary><div className="mt-4">
  <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-wider text-[#64818a]">Planejamento semanal</p><h2 className="mt-1 text-xl font-bold">Horário de estudos do aluno</h2><p className="mt-1 text-sm text-[#718080]">Clique nas células de 30 minutos, preencha a atividade e salve tudo de uma vez.</p></div><span className="rounded-full bg-[#f0edfb] px-3 py-1.5 text-xs font-semibold text-[#7058a8]">05h às 22h</span></div>
  <div className="mt-4 overflow-x-auto rounded-xl border border-[#dfe6e0]"><table className="w-full min-w-[760px] border-collapse text-center text-xs"><thead><tr className="bg-[#526b50] text-white"><th className="sticky left-0 z-10 bg-[#526b50] px-3 py-3">Hora</th>{DAYS.map(d=><th key={d} className="px-2 py-3">{d}</th>)}</tr></thead><tbody>{TIMES.map((time,i)=><tr key={time} className={i%2===0?"bg-[#f2f5ef]":"bg-white"}><th className="sticky left-0 z-[1] border border-[#dce3dc] bg-[#e6ecdf] px-2 py-2 font-semibold text-[#526b50]">{time}</th>{DAYS.map((_,day)=>{const k=key(day,time),item=slots.get(k),active=selected.includes(k);return <td key={k} className="h-10 border border-[#dce3dc] p-0"><button type="button" onClick={()=>toggle(day,time)} aria-label={DAYS[day]+" "+time} className={"h-full w-full min-w-[78px] px-1 text-[10px] transition "+(active?"bg-[#d9c9f6] ring-2 ring-inset ring-[#8068b4]":item?"bg-[#dcebe4] text-[#315e49] hover:bg-[#c9e0d4]":"hover:bg-[#e8e2f6]")}>{item?<span className="line-clamp-2 font-semibold">{item.subject}</span>:active?"Selecionado":""}</button></td>})}</tr>)}</tbody></table></div>
  <div className="mt-4 rounded-2xl bg-[#f7f8f5] p-4"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-semibold">Adicionar atividade aos horários selecionados</p><span className="text-xs text-[#718080]">{selected.length} célula(s) selecionada(s)</span></div><div className="mt-3 grid gap-3 sm:grid-cols-3"><input value={subject} onChange={e=>setSubject(e.target.value)} maxLength={100} placeholder="Disciplina (obrigatório)" className="rounded-xl border border-[#dce3df] bg-white px-3 py-3 text-sm"/><input value={activity} onChange={e=>setActivity(e.target.value)} placeholder="Conteúdo ou atividade" className="rounded-xl border border-[#dce3df] bg-white px-3 py-3 text-sm"/><input value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Orientações (opcional)" className="rounded-xl border border-[#dce3df] bg-white px-3 py-3 text-sm"/></div><div className="mt-3 flex flex-wrap gap-2"><button type="button" onClick={apply} disabled={!selected.length} className="rounded-xl bg-[#8068b4] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-40">Aplicar aos selecionados</button><button type="button" onClick={()=>setSelected([])} className="rounded-xl border border-[#dce3df] px-4 py-2.5 text-sm font-semibold">Limpar seleção</button><button type="button" onClick={clear} className="rounded-xl border border-red-200 px-4 py-2.5 text-sm font-semibold text-red-700">Limpar calendário</button></div></div>
  <div className="mt-4 flex flex-wrap items-center justify-between gap-3"><p className="text-xs text-[#718080]">As alterações ficam em rascunho até salvar. O aluno verá a versão publicada na página Minha mentoria.</p><button type="button" onClick={save} disabled={saving} className="rounded-xl bg-[#376f7d] px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">{saving?"Salvando...":"Salvar calendário completo"}</button></div>
  </div></details>
  {message?<p aria-live="polite" className="mt-3 rounded-lg bg-[#eef3ef] p-3 text-sm text-[#426b56]">{message}</p>:null}
 </section>;
}
