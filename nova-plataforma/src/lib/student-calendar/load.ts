import "server-only";
import type { createSupabaseServerClient } from "@/lib/supabase/server";
import {safeHttps,monitoriaAreaLabel,isMonitoriaArea} from "@/lib/monitoria/areas";
import {dateKey,dayInstant,rangeDays,weekStart,weekday} from "./dates";
import type {CalendarData,CalendarEvent} from "./types";

type Client=Awaited<ReturnType<typeof createSupabaseServerClient>>;
type Row={id:string;[key:string]:any};
type Result={data:unknown;error:unknown};
const relationship=(v:any)=>Array.isArray(v)?v[0]:v;
const durationEnd=(start:string,minutes:number)=>new Date(Date.parse(start)+minutes*60000).toISOString();
export async function loadStudentCalendar(s:Client, studentId:string,start:string,end:string,options:{dashboard?:boolean}={}):Promise<CalendarData> {
 const events:CalendarEvent[]=[],errors:string[]=[];
 const from=dayInstant(start),until=dayInstant(end),today=dateKey();
 const add=(e:CalendarEvent)=>{if(e.day>=start&&e.day<end)events.push(e);};
 const timed=(e:Omit<CalendarEvent,"day"> & {start:string})=>add({...e,day:dateKey(e.start)});
 const items=(r:Result,label:string):Row[]=>{if(r.error){errors.push(label);return [];}return (r.data||[]) as Row[];};
 // Materialize recurring live meetings only when viewing a current/future period.
 const interactivePromise=(async()=>{
   if(end>today){
     let result=await s.rpc(options.dashboard?"sync_dashboard_monitoring_if_due":"sync_interactive_monitoring_weekly_sessions");
     if(options.dashboard&&result.error?.code==="PGRST202")result=await s.rpc("sync_interactive_monitoring_weekly_sessions");
     if(result.error)errors.push("Horários recorrentes");
   }
   return s.from("interactive_monitoring_sessions").select("id,title,starts_at,ends_at,status,monitoring_area,subject_label,meeting_url,recording_url").in("status",["scheduled","completed"]).gte("starts_at",from).lt("starts_at",until).order("starts_at");
 })();
 const [interactive,essay,simulado,links,diagnostics,enrollments,requests,lessons]=await Promise.all([
  interactivePromise,
  s.from("monitoring_availability_slots").select("id,starts_at,ends_at,status,corrector_confirmed_at").eq("booked_by",studentId).in("status",["booked","cancelled"]).gte("starts_at",from).lt("starts_at",until).order("starts_at"),
  s.from("accompaniment_bookings").select("id,status,accompaniment_availability_slots!inner(starts_at,ends_at)").eq("student_id",studentId).gte("accompaniment_availability_slots.starts_at",from).lt("accompaniment_availability_slots.starts_at",until),
  s.from("simulado_meeting_links").select("booking_id,meeting_url").eq("student_id",studentId),
  s.from("simulado_diagnostics").select("booking_id,exam_title").eq("student_id",studentId),
  s.from("mentorship_enrollments").select("id,status,starts_at,ends_at").eq("student_id",studentId).in("status",["active","completed","paused","cancelled"]),
  s.from("mentorship_session_requests").select("id,requested_at,duration_minutes,status,session_id").eq("student_id",studentId).eq("status","pending").gte("requested_at",from).lt("requested_at",until),
  s.from("private_lesson_requests").select("id,requested_at,status,private_lesson_subjects(name)").eq("student_id",studentId).in("status",["accepted","scheduled","completed"]).gte("requested_at",from).lt("requested_at",until),
 ]);
 for(const r of items(interactive,"Monitorias interativas"))timed({id:"interactive:"+r.id,kind:"interactive",title:r.title,detail:r.subject_label||monitoriaAreaLabel(r.monitoring_area),start:r.starts_at,end:r.ends_at,status:r.status,href:"/student/monitoria-interativa"+(isMonitoriaArea(r.monitoring_area)?"?area="+r.monitoring_area:""),meeting:r.status==="scheduled"?safeHttps(r.meeting_url):undefined,recording:safeHttps(r.recording_url)});
 for(const r of items(essay,"Monitorias de redação"))timed({id:"essay:"+r.id,kind:"essay",title:"Monitoria de redação",start:r.starts_at,end:r.ends_at,status:r.status==="cancelled"?"cancelled":r.corrector_confirmed_at?"confirmed":"scheduled",href:"/student/monitoria"});
 const linkMap=new Map(items(links,"Links dos simulados").map(r=>[r.booking_id,safeHttps(r.meeting_url)]));
 const examMap=new Map(items(diagnostics,"Diagnósticos dos simulados").map(r=>[r.booking_id,r.exam_title as string]));
 for(const r of items(simulado,"Simulados")){const slot=relationship(r.accompaniment_availability_slots);if(slot?.starts_at)timed({id:"simulado:"+r.id,kind:"simulado",title:"Acompanhamento de simulado",detail:examMap.get(r.id),start:slot.starts_at,end:slot.ends_at,status:r.status,href:"/student/acompanhamento",meeting:r.status==="scheduled"?linkMap.get(r.id):undefined});}
 for(const r of items(requests,"Solicitações de mentoria"))if(!r.session_id)timed({id:"request:"+r.id,kind:"mentorship",title:"Solicitação de encontro",start:r.requested_at,end:durationEnd(r.requested_at,r.duration_minutes),status:"pending",href:"/student/mentoria"});
 for(const r of items(lessons,"Aulas particulares"))if(r.requested_at)timed({id:"lesson:"+r.id,kind:"lesson",title:"Aula particular",detail:relationship(r.private_lesson_subjects)?.name,start:r.requested_at,status:r.status,href:"/student/aulas"});
 const enrollmentRows=items(enrollments,"Matrículas de mentoria");
 const ids=enrollmentRows.map(r=>r.id),activeRows=enrollmentRows.filter(r=>r.status==="active"),activeIds=activeRows.map(r=>r.id);
 const empty=Promise.resolve({data:[],error:null});
 const tasksPromise=(async()=>{
   if(!activeIds.length)return {data:[],error:null};
   await Promise.all(activeIds.map(async id=>{const {error}=await s.rpc("rollover_mentorship_commitments",{target_enrollment_id:id});if(error)errors.push("Checklist semanal");}));
   return s.from("mentorship_daily_tasks").select("id,enrollment_id,weekday,title,details,status,completed_at,created_at").in("enrollment_id",activeIds);
 })();
 const [sessions,goals,tasks]=await Promise.all([
  ids.length?s.from("mentorship_sessions").select("id,enrollment_id,scheduled_at,duration_minutes,meeting_url,status").in("enrollment_id",ids).gte("scheduled_at",from).lt("scheduled_at",until):empty,
  ids.length?s.from("mentorship_goals").select("id,enrollment_id,title,description,due_date,status").in("enrollment_id",ids).gte("due_date",start).lt("due_date",end):empty,
  tasksPromise
 ]);
 for(const r of items(sessions,"Encontros de mentoria"))timed({id:"mentorship:"+r.id,kind:"mentorship",title:"Encontro com o mentor",start:r.scheduled_at,end:durationEnd(r.scheduled_at,r.duration_minutes),status:r.status,href:"/student/mentoria#encontros",meeting:r.status==="scheduled"?safeHttps(r.meeting_url):undefined});
 for(const r of items(goals,"Metas de mentoria"))if(r.due_date)add({id:"goal:"+r.id,day:r.due_date,kind:"goal",title:r.title,detail:r.description||"Prazo da meta",status:r.status,href:"/student/mentoria#metas",action:activeIds.includes(r.enrollment_id)?{type:"goal",id:r.id,completed:r.status==="completed"}:undefined});
 const days=rangeDays(start,end);
 // Only explicit extra tasks belong in the general calendar. The fixed study grid stays in mentoring.
 const activeDay=(r:Row,d:string)=>{
  const e=activeRows.find(e=>e.id===r.enrollment_id);
  return !!e&&weekday(d)===Number(r.weekday)&&d>=weekStart(today)&&(!e.starts_at||d>=dateKey(e.starts_at))&&(!e.ends_at||d<=dateKey(e.ends_at))&&(!r.created_at||d>=dateKey(r.created_at));
 };
 for(const r of items(tasks,"Atividades do mentor"))for(const d of days)if(activeDay(r,d)){
  const status=weekStart(d)===weekStart(today)?r.status:"pending";
  add({id:"task:"+r.id+":"+d,day:d,kind:"study",title:r.title,detail:r.details||"Atividade extra do mentor",status,href:"/student/mentoria",action:weekStart(d)===weekStart(today)?{type:"task",id:r.id,completed:r.status==="completed"}:undefined});
 }
 return {events:events.sort((a,b)=>a.day.localeCompare(b.day)||(a.start||"").localeCompare(b.start||"")||a.title.localeCompare(b.title)),errors:[...new Set(errors)]};
}
