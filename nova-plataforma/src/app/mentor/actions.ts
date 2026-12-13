"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
async function mentorClient(){
 const supabase=await createSupabaseServerClient(); const {data:{user}}=await supabase.auth.getUser();
 if(!user) redirect("/login");
 const {data:p}=await supabase.from("profiles").select("role").eq("id",user.id).single();
 if(p?.role!=="mentor" && p?.role!=="admin") redirect("/");
 return {supabase,user,role:p.role};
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
 const {supabase,user,role}=await mentorClient(); const enrollment=String(fd.get("enrollment_id")||"");
 const title=String(fd.get("title")||"").trim(), description=String(fd.get("description")||"").trim(), due=String(fd.get("due_date")||"");
 if(!enrollment||!title) throw new Error("Informe a meta."); await verifyEnrollment(supabase,enrollment,user.id,role);
 const {error}=await supabase.from("mentorship_goals").insert({enrollment_id:enrollment,title,description,due_date:due||null,status:"pending",created_by:user.id});
 if(error) throw new Error(error.message); revalidatePath("/mentor"); revalidatePath("/student/mentoria");
}
export async function createMentorshipSession(fd:FormData){
 const {supabase,user,role}=await mentorClient(); const enrollment=String(fd.get("enrollment_id")||"");
 const scheduled=String(fd.get("scheduled_at")||""), duration=Number(fd.get("duration_minutes")||30);
 const meeting=String(fd.get("meeting_url")||"").trim(), notes=String(fd.get("notes")||"").trim();
 if(!enrollment||!scheduled||!Number.isInteger(duration)||duration<10||duration>240) throw new Error("Confira data, horário e duração.");
 await verifyEnrollment(supabase,enrollment,user.id,role);
 const {error}=await supabase.from("mentorship_sessions").insert({enrollment_id:enrollment,scheduled_at:new Date(scheduled).toISOString(),duration_minutes:duration,meeting_url:meeting||null,notes,status:"scheduled"});
 if(error) throw new Error(error.message); revalidatePath("/mentor"); revalidatePath("/student/mentoria");
}