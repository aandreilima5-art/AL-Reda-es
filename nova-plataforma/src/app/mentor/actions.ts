"use server";
import {scheduleProfessionalNotificationDelivery} from "@/lib/notifications/delivery";
import { randomUUID } from "node:crypto";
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
 scheduleProfessionalNotificationDelivery();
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
 scheduleProfessionalNotificationDelivery();
 revalidatePath("/mentor"); revalidatePath("/student/mentoria");
}

export async function cancelMentorshipSession(fd:FormData){
 const {supabase}=await mentorClient();
 const id=String(fd.get("session_id")||"").trim();
 if(!id) throw new Error("Encontro não informado.");
 const {error}=await supabase.rpc("mentor_cancel_session",{target_session_id:id});
 if(error) throw new Error(error.message);
 scheduleProfessionalNotificationDelivery();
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
 scheduleProfessionalNotificationDelivery();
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
 const {supabase}=await mentorClient();
 let entries:unknown;
 try { entries=JSON.parse(serialized); } catch { throw new Error("A lista de horários está inválida."); }
 if(!Array.isArray(entries)||entries.length>100) throw new Error("Ajuste a quantidade de faixas (máximo de 100).");

 const {data,error}=await supabase.rpc("mentor_save_weekly_availability_batch",{
  target_entries:entries
 });
 if(error) throw new Error(error.message);
 revalidatePath("/mentor/agenda");
 revalidatePath("/student/mentoria");
 return {success:true,availability:Array.isArray(data)?data:[],saved:Array.isArray(data)?data.length:0};
}


export async function saveStudentWeeklySchedule(enrollmentId:string, serialized:string){
 const {supabase,user,role}=await mentorClient();
 if(!enrollmentId) throw new Error("Aluno não identificado.");
 await verifyEnrollment(supabase,enrollmentId,user.id,role);
 let entries:unknown;
 try{entries=JSON.parse(serialized);}catch{throw new Error("O calendário enviado é inválido.");}
 if(!Array.isArray(entries)||entries.length>238) throw new Error("O calendário deve ter no máximo 238 horários.");
 const {data,error}=await supabase.rpc("mentor_save_student_weekly_schedule",{
  target_enrollment_id:enrollmentId,target_entries:entries
 });
 if(error) throw new Error(error.message);
 revalidatePath("/mentor");
 revalidatePath("/student/mentoria");
 revalidatePath("/student");
 return {success:true,saved:Number(data)||0};
}

export async function saveStudentDailyTasks(enrollmentId:string,serialized:string){
 const {supabase,user,role}=await mentorClient();
 if(!enrollmentId) throw new Error("Aluno não identificado.");
 await verifyEnrollment(supabase,enrollmentId,user.id,role);
 let tasks:unknown;
 try{tasks=JSON.parse(serialized);}catch{throw new Error("A lista de atividades é inválida.");}
 if(!Array.isArray(tasks)||tasks.length>200) throw new Error("O limite é de 200 atividades por aluno.");
 const {data,error}=await supabase.rpc("mentor_save_student_daily_tasks",{
  target_enrollment_id:enrollmentId,target_tasks:tasks
 });
 if(error) throw new Error(error.message);
 revalidatePath("/mentor"); revalidatePath("/student/mentoria"); revalidatePath("/student");
 const refreshed=await supabase.from("mentorship_daily_tasks").select("id,weekday,title,details,status,time_period").eq("enrollment_id",enrollmentId).order("weekday").order("created_at");
 if(refreshed.error)throw new Error(refreshed.error.message);
 revalidatePath("/student/calendario");
 return {saved:Number(data)||0,tasks:refreshed.data||[]};
}


export async function saveMentorPublicProfile(fd:FormData){
 const {supabase,user}=await mentorClient();
 const {data:access}=await supabase.from("mentor_profiles").select("is_enabled").eq("profile_id",user.id).maybeSingle();
 if(access?.is_enabled!==true) throw new Error("Seu acesso de mentor precisa estar habilitado.");
 const {data:profile}=await supabase.from("profiles").select("full_name").eq("id",user.id).single();
 const value=(name:string,max=3000)=>String(fd.get(name)||"").trim().slice(0,max);
 const ageRaw=value("age",3),age=ageRaw?Number(ageRaw):null;
 if(age!==null&&(!Number.isInteger(age)||age<18||age>100)) throw new Error("Informe uma idade válida.");
 const {data:current,error:currentError}=await supabase.from("mentor_public_profiles").select("photo_url").eq("mentor_id",user.id).maybeSingle();
 if(currentError)throw new Error(currentError.message);
 const file=fd.get("photo_file");
 let photoUrl=fd.get("remove_photo")==="1"?null:current?.photo_url||null;
 let uploaded:string|null=null;
 if(file instanceof File&&file.size>0){
  if(file.size>2*1024*1024)throw new Error("A foto deve ter até 2 MB.");
  const bytes=new Uint8Array(await file.arrayBuffer());
  const jpeg=bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
  const png=bytes.length>=8&&[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v);
  const webp=bytes.length>=12&&String.fromCharCode(...bytes.slice(0,4))==="RIFF"&&String.fromCharCode(...bytes.slice(8,12))==="WEBP";
  const ext=jpeg&&file.type==="image/jpeg"?"jpg":png&&file.type==="image/png"?"png":webp&&file.type==="image/webp"?"webp":null;
  if(!ext)throw new Error("Selecione uma foto JPG, PNG ou WEBP válida.");
  uploaded=user.id+"/"+randomUUID()+"."+ext;
  const {error:uploadError}=await supabase.storage.from("mentor-photos").upload(uploaded,file,{contentType:file.type,upsert:false});
  if(uploadError)throw new Error("Não foi possível enviar a foto: "+uploadError.message);
  photoUrl=supabase.storage.from("mentor-photos").getPublicUrl(uploaded).data.publicUrl;
 }
 const payload={mentor_id:user.id,display_name:value("display_name",120)||profile?.full_name||"Mentor",photo_url:photoUrl,headline:value("headline",180)||null,age,education:value("education"),trajectory:value("trajectory"),subjects:value("subjects"),teaching_style:value("teaching_style"),interests:value("interests"),favorite_music:value("favorite_music"),hobbies:value("hobbies"),updated_at:new Date().toISOString()};
 const {error}=await supabase.from("mentor_public_profiles").upsert(payload,{onConflict:"mentor_id"});
 if(error){if(uploaded)await supabase.storage.from("mentor-photos").remove([uploaded]);throw new Error(error.message);}
 // Delete only previous objects in this user's own folder, never an external URL.
 if(current?.photo_url&&current.photo_url!==photoUrl){
  const root=supabase.storage.from("mentor-photos").getPublicUrl(user.id+"/").data.publicUrl;
  if(current.photo_url.startsWith(root)){
   const name=current.photo_url.slice(root.length);
   if(/^[a-f0-9-]+\.(jpg|png|webp)$/i.test(name))await supabase.storage.from("mentor-photos").remove([user.id+"/"+name]);
  }
 }
 revalidatePath("/mentor/perfil");revalidatePath("/student/mentoria");
}
