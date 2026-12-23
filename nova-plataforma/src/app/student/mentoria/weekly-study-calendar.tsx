"use client";
import {useState,useTransition} from "react";
import {useRouter} from "next/navigation";
import {updateStudentDailyTaskStatus} from "./actions";
type Item={weekday:number;starts_at:string;ends_at:string;subject:string;activity?:string|null;notes?:string|null};
type Task={id:string;weekday:number;title:string;details?:string|null;status:string;time_period?:string};
const days=["Domingo","Segunda","Terça","Quarta","Quinta","Sexta","Sábado"];
const order=[1,2,3,4,5,6,0];
const periods:Record<string,string>={anytime:"Qualquer horário",morning:"Manhã",afternoon:"Tarde",evening:"Noite"};
function consolidate(items:Item[]){
 const result:Item[]=[];
 for(const item of [...items].sort((a,b)=>a.starts_at.localeCompare(b.starts_at))){
  const prev=result.at(-1);
  if(prev&&prev.ends_at.slice(0,5)===item.starts_at.slice(0,5)&&prev.subject===item.subject&&prev.activity===item.activity&&prev.notes===item.notes)prev.ends_at=item.ends_at;
  else result.push({...item});
 }return result;
}
export default function StudentWeeklyStudyCalendar({items,tasks}:{items:Item[];tasks:Task[]}){
 const todayName=new Intl.DateTimeFormat("en-US",{timeZone:"America/Recife",weekday:"short"}).format(new Date());
 const today=["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].indexOf(todayName);
 const [day,setDay]=useState(today);
 const [pending,startTransition]=useTransition();
 const [error,setError]=useState("");
 const router=useRouter();
 const schedule=consolidate(items.filter(i=>i.weekday===day));
 const commitments=tasks.filter(t=>t.weekday===day);
 function toggle(task:Task){
  setError("");startTransition(async()=>{try{const data=new FormData();data.set("task_id",task.id);data.set("status",task.status==="completed"?"pending":"completed");await updateStudentDailyTaskStatus(data);router.refresh();}catch(e){setError(e instanceof Error?e.message:"Não foi possível atualizar.");}});
 }
 return <section className="rsa-work-panel mt-6 rounded-2xl border p-4 sm:p-6">
  <h2 className="text-xl font-bold">Meu cronograma semanal</h2><p className="mt-1 text-sm">Horários de estudo e compromissos definidos pelo seu mentor.</p>
  <div className="mt-5 grid grid-cols-7 gap-1 sm:gap-2" role="group" aria-label="Dia da semana">{order.map(d=><button key={d} type="button" aria-pressed={d===day} onClick={()=>setDay(d)} className={"rsa-week-day rounded-xl border px-1 py-3 text-center text-xs font-semibold sm:text-sm "+(d===day?"rsa-week-selected":"")}><span className="block">{days[d].slice(0,3)}</span><span className="mt-1 block text-[10px] font-normal">{d===today?"Hoje":"\u00a0"}</span></button>)}</div>
  <div className="mt-5 grid gap-5 lg:grid-cols-2">
   <div><h3 className="text-base font-semibold">Horários · {days[day]}</h3><div className="mt-3 space-y-2">{schedule.length?schedule.map((i,n)=><div key={n} className="rsa-study-item rounded-xl border p-3"><span className="text-xs font-semibold text-[var(--rsa-muted)]">{i.starts_at.slice(0,5)} – {i.ends_at.slice(0,5)}</span><h4 className="mt-1 font-semibold">{i.subject}</h4>{i.activity&&<p className="mt-1 text-sm">{i.activity}</p>}{i.notes&&<p className="mt-1 text-xs">{i.notes}</p>}</div>):<p className="rsa-work-inset rounded-xl p-4 text-sm">Nenhum horário planejado.</p>}</div></div>
   <div><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-base font-semibold">Compromissos</h3><span className="text-xs font-medium text-[var(--rsa-muted)]">{commitments.filter(t=>t.status==="completed").length}/{commitments.length} concluídos</span></div><p className="mt-1 text-xs">Marque o que cumprir nesta semana.</p><div className="mt-3 space-y-2">{commitments.length?commitments.map(t=><label key={t.id} className="rsa-work-inset flex cursor-pointer items-start gap-3 rounded-xl border p-3"><input type="checkbox" checked={t.status==="completed"} onChange={()=>toggle(t)} disabled={pending} className="mt-1 size-4 shrink-0 accent-[var(--rsa-action)]"/><span className="min-w-0"><span className={"block text-sm font-semibold "+(t.status==="completed"?"line-through":"")}>{t.title}</span><span className="mt-1 block text-xs text-[var(--rsa-muted)]">{periods[t.time_period||"anytime"]}{t.details?" · "+t.details:""}</span></span></label>):<p className="rsa-work-inset rounded-xl p-4 text-sm">Nenhum compromisso neste dia.</p>}</div>{error&&<p role="alert" className="mt-2 text-sm text-[var(--rsa-danger)]">{error}</p>}</div>
  </div>
 </section>
}
