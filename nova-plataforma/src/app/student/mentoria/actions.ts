"use server";

import {revalidatePath} from "next/cache";
import {redirect} from "next/navigation";
import {createSupabaseServerClient} from "@/lib/supabase/server";

export async function requestMentorshipSession(fd:FormData){
 const supabase=await createSupabaseServerClient();
 const {data:{user}}=await supabase.auth.getUser();
 if(!user) redirect("/login");
 const enrollmentId=String(fd.get("enrollment_id")||"").trim();
 const requestedRaw=String(fd.get("requested_at")||"").trim();
 const note=String(fd.get("student_note")||"").trim().slice(0,1000);
 if(!enrollmentId||!requestedRaw) throw new Error("Horário ou matrícula inválidos.");
 const {data:enrollment,error:enrollmentError}=await supabase.from("mentorship_enrollments")
  .select("id,mentor_id,status").eq("id",enrollmentId).eq("student_id",user.id).eq("status","active").single();
 if(enrollmentError||!enrollment?.mentor_id) throw new Error("Sua mentoria ainda não possui um mentor vinculado.");
 const start=new Date(requestedRaw);
 if(Number.isNaN(start.getTime())||start.getTime()<=Date.now()) throw new Error("Escolha um horário futuro.");
 const localDate=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Recife",year:"numeric",month:"2-digit",day:"2-digit"}).format(start);
 const weekday=Number(new Intl.DateTimeFormat("en-US",{timeZone:"America/Recife",weekday:"short"}).format(start)==="Sun"?0:new Intl.DateTimeFormat("en-US",{timeZone:"America/Recife",weekday:"short"}).format(start)==="Mon"?1:new Intl.DateTimeFormat("en-US",{timeZone:"America/Recife",weekday:"short"}).format(start)==="Tue"?2:new Intl.DateTimeFormat("en-US",{timeZone:"America/Recife",weekday:"short"}).format(start)==="Wed"?3:new Intl.DateTimeFormat("en-US",{timeZone:"America/Recife",weekday:"short"}).format(start)==="Thu"?4:new Intl.DateTimeFormat("en-US",{timeZone:"America/Recife",weekday:"short"}).format(start)==="Fri"?5:6);
 const parts=new Intl.DateTimeFormat("en-GB",{timeZone:"America/Recife",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(start);
 const hour=Number(parts.find(p=>p.type==="hour")?.value||0),minute=Number(parts.find(p=>p.type==="minute")?.value||0);
 const time=hour*60+minute;
 const {data:windows,error:windowError}=await supabase.from("mentorship_weekly_availability").select("starts_at,ends_at,slot_minutes")
  .eq("mentor_id",enrollment.mentor_id).eq("weekday",weekday).eq("active",true);
 if(windowError) throw new Error(windowError.message);
 const window=(windows||[]).find((w:any)=>{
  const [sh,sm]=String(w.starts_at).slice(0,5).split(":").map(Number);
  const [eh,em]=String(w.ends_at).slice(0,5).split(":").map(Number);
  const from=sh*60+sm,to=eh*60+em,duration=Number(w.slot_minutes);
  return time>=from&&time+duration<=to&&(time-from)%duration===0;
 });
 if(!window) throw new Error("Esse horário não pertence à disponibilidade semanal do mentor.");
 const duration=Number(window.slot_minutes),end=new Date(start.getTime()+duration*60000);
 const {data:mentorEnrollments,error:mentorEnrollmentsError}=await supabase.from("mentorship_enrollments").select("id")
  .eq("mentor_id",enrollment.mentor_id).eq("status","active");
 if(mentorEnrollmentsError) throw new Error(mentorEnrollmentsError.message);
 const ids=(mentorEnrollments||[]).map((x:any)=>x.id);
 if(ids.length){
  const [{data:sessions,error:sessionsError},{data:requests,error:requestsError}]=await Promise.all([
   supabase.from("mentorship_sessions").select("scheduled_at,duration_minutes").in("enrollment_id",ids).eq("status","scheduled"),
   supabase.from("mentorship_session_requests").select("requested_at,duration_minutes").eq("mentor_id",enrollment.mentor_id).eq("status","pending")
  ]);
  if(sessionsError) throw new Error(sessionsError.message);
  if(requestsError) throw new Error(requestsError.message);
  const conflicts=[...(sessions||[]),...(requests||[])].some((x:any)=>{
   const a=new Date(x.scheduled_at||x.requested_at).getTime(),b=a+Number(x.duration_minutes)*60000;
   return start.getTime()<b&&end.getTime()>a;
  });
  if(conflicts) throw new Error("Esse horário acabou de ser solicitado ou reservado. Escolha outro.");
 }
 const {error}=await supabase.from("mentorship_session_requests").insert({
  enrollment_id:enrollmentId,mentor_id:enrollment.mentor_id,student_id:user.id,
  requested_at:start.toISOString(),duration_minutes:duration,status:"pending",student_note:note||null
 });
 if(error) throw new Error(error.message);
 revalidatePath("/student/mentoria"); revalidatePath("/mentor/agenda");
}
