import { monitoriaAreaLabel } from "@/lib/monitoria/areas";
export const MONITORIA_DAYS=["Segunda-feira","Terça-feira","Quarta-feira","Quinta-feira","Sexta-feira","Sábado","Domingo"];
export type Subject={id:string;name:string;monitoring_area:string|null};
export type WeeklySchedule={monitor_id:string;subject_id:string;weekday:number;starts_local:string;duration_minutes:number;title:string;is_active:boolean;meeting_url:string|null};
const field="mt-1 w-full rounded-xl border border-white/10 bg-[#0a2032] px-3 py-2.5 text-sm text-white";
export default function WeeklySchedules({subjects,schedules,action,profileId}:{subjects:Subject[];schedules:WeeklySchedule[];action:(form:FormData)=>Promise<void>;profileId?:string}){
 return <div className="mt-4 space-y-3">{subjects.map(d=>{
  const schedule=schedules.find(w=>w.subject_id===d.id);
  return <details key={d.id} className="rounded-xl border border-white/10 bg-[#0b2033] p-4">
   <summary className="cursor-pointer text-sm font-bold"><span className="text-[#69f0c4]">{d.name}</span> <span className="ml-2 font-normal text-slate-400">· {monitoriaAreaLabel(d.monitoring_area)} · {schedule?.is_active?MONITORIA_DAYS[schedule.weekday-1]+", "+String(schedule.starts_local).slice(0,5):"Sem recorrência ativa"}</span></summary>
   {d.monitoring_area?<form action={action} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
    {profileId?<input type="hidden" name="profile_id" value={profileId}/>:null}<input type="hidden" name="subject_id" value={d.id}/>
    <label className="text-xs font-semibold text-slate-300">Dia da semana<select name="weekday" defaultValue={schedule?.weekday||1} className={field}>{MONITORIA_DAYS.map((day,i)=><option key={day} value={i+1}>{day}</option>)}</select></label>
    <label className="text-xs font-semibold text-slate-300">Horário (Recife)<input name="starts_local" type="time" required defaultValue={schedule?.starts_local?.slice(0,5)||"19:00"} className={field}/></label>
    <label className="text-xs font-semibold text-slate-300">Duração em minutos<input name="duration_minutes" type="number" min={15} max={240} required defaultValue={schedule?.duration_minutes||60} className={field}/></label>
    <label className="text-xs font-semibold text-slate-300 sm:col-span-2">Título<input name="title" minLength={3} maxLength={140} required defaultValue={schedule?.title||"Monitoria de "+d.name} className={field}/></label>
    <label className="flex items-center gap-2 text-sm text-slate-300"><input name="is_active" type="checkbox" defaultChecked={schedule?.is_active??true}/> Recorrência ativa</label>
    <label className="text-xs font-semibold text-slate-300 sm:col-span-2">Link recorrente da chamada (opcional)<input name="meeting_url" type="url" maxLength={1500} placeholder="https://meet.google.com/..." defaultValue={schedule?.meeting_url||""} className={field}/></label>
    <div className="flex items-end"><button className="rounded-xl bg-[#20d6a0] px-4 py-3 text-sm font-bold text-[#08283a]">Salvar agenda</button></div>
   </form>:<p className="mt-3 text-sm text-amber-200">Vincule esta disciplina a uma das quatro áreas na gestão de monitores antes de configurar o horário.</p>}
  </details>
 })}</div>;
}
