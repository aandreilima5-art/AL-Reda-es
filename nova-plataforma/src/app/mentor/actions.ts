"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
async function mentorClient(){
 const supabase=await createSupabaseServerClient();
 const {data:{user}}=await supabase.auth.getUser();
 if(!user) redirect("/login");
 const [{data:p},{data:mentorAccess}]=await Promise.all([
  supabase.from("profiles").select("role").eq("id",user.id).maybeSingle(),
  supabase.from("mentor_profiles").select("is_enabled").eq("profile_id",user.id).maybeSingle()
 ]);
 const isAdmin=p?.role==="admin";
 const hasMentorAccess=p?.role==="mentor" || mentorAccess?.is_enabled===true;
 if(!isAdmin && !hasMentorAccess) redirect("/");
 // Normaliza o papel apenas dentro do ambiente de mentoria. O papel principal
 // da conta continua intacto (professor/corretor).
 return {supabase,user,role:isAdmin?"admin":"mentor"};
}
async function verifyEnrollment(supabase:any,id:string,userId:string,role:string){
 let q=supabase.from("mentorship_enrollments").select("id").eq("id",id);
 if(role!=="admin") q=q.eq("mentor_id",userId);
 const {data,error}=await q.single(); if(error||!data) throw new Error("Mentoria não encontrada ou sem permissão.");
}
export async function saveMentorshipStudyPlan(fd:FormData){
 const {supabase,user,role}=await mentorClient(); const enrollment=String(fd.get("enrollment_id")||"");
 const title=String(fd.get("title")||"").trim(), objective=String(fd.get("objective")||"").trim(), content=String(fd.get("content")||"").trim();
 if(!enrollment||!title) throw new Error("Informe o título do plano de estudos.");
 await verifyEnrollment(supabase,enrollment,user.id,role);
 const {error}=await supabase.from("mentorship_study_plans").upsert({enrollment_id:enrollment,title,objective,content,updated_by:user.id},{onConflict:"enrollment_id"});
 if(error) throw new Error(error.message); revalidatePath("/mentor"); revalidatePath("/student/mentoria");
}
export async function createMentorshipGoal(fd:FormData){
 const {supabase,user,role}=await mentorClient();
 const enrollment=String(fd.get("enrollment_id")||"");
 const singleTitle=String(fd.get("title")||"").trim();
 const goalsText=String(fd.get("goals")||"").trim();
 const description=String(fd.get("description")||"").trim();
 const due=String(fd.get("due_date")||"");
 const titles=(goalsText ? goalsText.split(/\\r?\\n/) : [singleTitle]).map(x=>x.trim()).filter(Boolean).slice(0,12);
 if(!enrollment||!titles.length) throw new Error("Registre pelo menos uma meta.");
 await verifyEnrollment(supabase,enrollment,user.id,role);
 const {error}=await supabase.from("mentorship_goals").insert(titles.map(title=>({
   enrollment_id:enrollment,title,description:description||null,due_date:due||null,status:"pending",created_by:user.id
 })));
 if(error) throw new Error(error.message);
 revalidatePath("/mentor"); revalidatePath("/student/mentoria"); revalidatePath("/student");
}
export async function createMentorshipSession(fd:FormData){
 const {supabase,user,role}=await mentorClient();
 const enrollment=String(fd.get("enrollment_id")||"");
 const scheduled=String(fd.get("scheduled_at")||""), duration=Number(fd.get("duration_minutes")||30);
 const meeting=String(fd.get("meeting_url")||"").trim(), notes=String(fd.get("notes")||"").trim();
 if(!enrollment||!scheduled||!Number.isInteger(duration)||duration<15||duration>240) throw new Error("Confira data, horário e duração.");
 await verifyEnrollment(supabase,enrollment,user.id,role);
 const startsAt=new Date(scheduled+":00-03:00");
 if(Number.isNaN(startsAt.getTime())) throw new Error("Data e horário inválidos.");
 const {error}=await supabase.rpc("mentor_create_session",{
  target_enrollment_id:enrollment,target_start:startsAt.toISOString(),target_duration:duration,
  target_meeting_url:meeting||null,target_notes:notes||null
 });
 if(error) throw new Error(error.message);
 revalidatePath("/mentor"); revalidatePath("/student/mentoria");
}

export async function updateMentorshipSession(fd:FormData){
 const {supabase}=await mentorClient();
 const id=String(fd.get("session_id")||"").trim();
 const scheduled=String(fd.get("scheduled_at")||"");
 const duration=Number(fd.get("duration_minutes")||30);
 const meeting=String(fd.get("meeting_url")||"").trim(),notes=String(fd.get("notes")||"").trim();
 if(!id||!scheduled||!Number.isInteger(duration)||duration<15||duration>240) throw new Error("Confira os dados do encontro.");
 const startsAt=new Date(scheduled+":00-03:00");
 if(Number.isNaN(startsAt.getTime())) throw new Error("Data e horário inválidos.");
 const {error}=await supabase.rpc("mentor_update_session",{
  target_session_id:id,target_start:startsAt.toISOString(),target_duration:duration,
  target_meeting_url:meeting||null,target_notes:notes||null
 });
 if(error) throw new Error(error.message);
 revalidatePath("/mentor"); revalidatePath("/student/mentoria");
}

export async function cancelMentorshipSession(fd:FormData){
 const {supabase}=await mentorClient();
 const id=String(fd.get("session_id")||"").trim();
 if(!id) throw new Error("Encontro não informado.");
 const {error}=await supabase.rpc("mentor_cancel_session",{target_session_id:id});
 if(error) throw new Error(error.message);
 revalidatePath("/mentor"); revalidatePath("/student/mentoria");
}

export async function saveWeeklyAvailability(fd:FormData){
 const {supabase,user,role}=await mentorClient();
 if(role!=="mentor"&&role!=="admin") throw new Error("Apenas mentores podem editar a disponibilidade.");
 const id=String(fd.get("id")||"").trim();
 const weekday=Number(fd.get("weekday"));
 const starts=String(fd.get("starts_at")||"");
 const ends=String(fd.get("ends_at")||"");
 const slot=Number(fd.get("slot_minutes")||30);
 if(!Number.isInteger(weekday)||weekday<0||weekday>6||!/^([01]\\d|2[0-3]):[0-5]\\d$/.test(starts)||!/^([01]\\d|2[0-3]):[0-5]\\d$/.test(ends)||ends<=starts||![30,45,60,90,120].includes(slot)) throw new Error("Confira o dia, os horários e a duração.");
 let overlapQuery=supabase.from("mentorship_weekly_availability").select("id,starts_at,ends_at").eq("mentor_id",user.id).eq("weekday",weekday).eq("active",true);
 if(id) overlapQuery=overlapQuery.neq("id",id);
 const {data:existing,error:overlapError}=await overlapQuery;
 if(overlapError) throw new Error(overlapError.message);
 const startMinutes=Number(starts.slice(0,2))*60+Number(starts.slice(3,5));
 const endMinutes=Number(ends.slice(0,2))*60+Number(ends.slice(3,5));
 const hasOverlap=(existing||[]).some((x:any)=>{
  const a=Number(String(x.starts_at).slice(0,2))*60+Number(String(x.starts_at).slice(3,5));
  const b=Number(String(x.ends_at).slice(0,2))*60+Number(String(x.ends_at).slice(3,5));
  return startMinutes<b&&endMinutes>a;
 });
 if(hasOverlap) throw new Error("Essa faixa se sobrepõe a outra disponibilidade do mesmo dia.");
 const payload={mentor_id:user.id,weekday,starts_at:starts,ends_at:ends,slot_minutes:slot,active:true};
 const result=id
  ? await supabase.from("mentorship_weekly_availability").update(payload).eq("id",id).eq("mentor_id",user.id)
  : await supabase.from("mentorship_weekly_availability").insert(payload);
 if(result.error) throw new Error(result.error.message);
 revalidatePath("/mentor/agenda"); revalidatePath("/student/mentoria");
}

export async function deleteWeeklyAvailability(fd:FormData){
 const {supabase,user,role}=await mentorClient();
 const id=String(fd.get("id")||"").trim();
 if(!id) throw new Error("Horário não informado.");
 let q=supabase.from("mentorship_weekly_availability").delete().eq("id",id);
 if(role!=="admin") q=q.eq("mentor_id",user.id);
 const {error}=await q;
 if(error) throw new Error(error.message);
 revalidatePath("/mentor/agenda"); revalidatePath("/student/mentoria");
}

export async function respondMentorshipSessionRequest(fd:FormData){
 const {supabase}=await mentorClient();
 const id=String(fd.get("request_id")||"").trim();
 const decision=String(fd.get("decision")||"");
 const note=String(fd.get("mentor_note")||"").trim().slice(0,2000);
 if(!id||!["approved","rejected"].includes(decision)) throw new Error("Solicitação inválida.");
 const {error}=await supabase.rpc("mentor_respond_mentorship_session_request",{
  target_request_id:id,decision,mentor_message:note||null
 });
 if(error) throw new Error(error.message);
 revalidatePath("/mentor"); revalidatePath("/mentor/agenda"); revalidatePath("/student/mentoria");
}

export async function updateMentorshipGoalStatus(fd:FormData){
 const {supabase,user,role}=await mentorClient();
 const enrollment=String(fd.get("enrollment_id")||"").trim();
 const goal=String(fd.get("goal_id")||"").trim();
 const status=String(fd.get("status")||"");
 if(!enrollment||!goal||!["pending","in_progress","completed"].includes(status)) throw new Error("Meta ou situação inválida.");
 await verifyEnrollment(supabase,enrollment,user.id,role);
 const {error}=await supabase.from("mentorship_goals").update({status}).eq("id",goal).eq("enrollment_id",enrollment);
 if(error) throw new Error(error.message);
 revalidatePath("/mentor"); revalidatePath("/student/mentoria");
}

export async function completeMentorshipSession(fd:FormData){
 const {supabase,user,role}=await mentorClient();
 const enrollment=String(fd.get("enrollment_id")||"").trim();
 const session=String(fd.get("session_id")||"").trim();
 if(!enrollment||!session) throw new Error("Encontro não informado.");
 await verifyEnrollment(supabase,enrollment,user.id,role);
 const {error}=await supabase.from("mentorship_sessions").update({status:"completed"}).eq("id",session).eq("enrollment_id",enrollment).eq("status","scheduled");
 if(error) throw new Error(error.message);
 revalidatePath("/mentor"); revalidatePath("/student/mentoria");
}

export async function saveWeeklyAvailabilityBatch(serialized: string) {
 const {supabase,user,role}=await mentorClient();
 if(role!=="mentor"&&role!=="admin") throw new Error("Apenas mentores podem editar a disponibilidade.");
 let entries:any[];
 try { entries=JSON.parse(serialized); } catch { throw new Error("A lista de horários está inválida."); }
 if(!Array.isArray(entries)||entries.length>100) throw new Error("Ajuste a quantidade de faixas (máximo de 100).");
 const normalized=entries.map((x:any)=>{
  const weekday=Number(x.weekday), starts=String(x.starts_at||""), ends=String(x.ends_at||""), slot=Number(x.slot_minutes);
  if(!Number.isInteger(weekday)||weekday<0||weekday>6||!/^([01]\d|2[0-3]):[0-5]\d$/.test(starts)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(ends)||ends<=starts||![30,45,60,90,120].includes(slot)) throw new Error("Confira o dia, os horários e a duração de cada faixa.");
  return {id:x.id?String(x.id):undefined,mentor_id:user.id,weekday,starts_at:starts,ends_at:ends,slot_minutes:slot,active:true};
 });
 for(let i=0;i<normalized.length;i++) for(let j=i+1;j<normalized.length;j++){
  const a=normalized[i],b=normalized[j];
  if(a.weekday===b.weekday && a.starts_at<b.ends_at && b.starts_at<a.ends_at) throw new Error("Existem faixas sobrepostas no mesmo dia. Ajuste antes de salvar.");
 }
 const {data:current,error:readError}=await supabase.from("mentorship_weekly_availability").select("id").eq("mentor_id",user.id);
 if(readError) throw new Error(readError.message);
 const currentIds=new Set((current||[]).map((x:any)=>x.id));
 const submittedIds=normalized.filter(x=>x.id).map(x=>x.id);
 if(submittedIds.some((id:string)=>!currentIds.has(id))) throw new Error("Uma das faixas não pertence à sua agenda. Atualize a página e tente novamente.");
 if(normalized.length){
  const {error}=await supabase.from("mentorship_weekly_availability").upsert(normalized,{onConflict:"id"});
  if(error) throw new Error("Não foi possível salvar as faixas: "+error.message);
 }
 const toDelete=[...currentIds].filter((id:any)=>!submittedIds.includes(id));
 if(toDelete.length){
  const {error}=await supabase.from("mentorship_weekly_availability").delete().eq("mentor_id",user.id).in("id",toDelete);
  if(error) throw new Error("Não foi possível remover as faixas antigas: "+error.message);
 }
 revalidatePath("/mentor/agenda"); revalidatePath("/student/mentoria");
 return {success:true,count:normalized.length};
}
