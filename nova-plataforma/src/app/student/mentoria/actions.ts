"use server";

import {revalidatePath} from "next/cache";
import {redirect} from "next/navigation";
import {createSupabaseServerClient} from "@/lib/supabase/server";

export async function requestMentorshipSession(fd:FormData){
 const supabase=await createSupabaseServerClient();
 const {data:{user}}=await supabase.auth.getUser();
 if(!user) redirect("/login");
 const enrollmentId=String(fd.get("enrollment_id")||"").trim();
 const requestedAt=String(fd.get("requested_at")||"").trim();
 const note=String(fd.get("student_note")||"").trim().slice(0,1000);
 if(!enrollmentId||!requestedAt) throw new Error("Horário ou matrícula inválidos.");
 const {error}=await supabase.rpc("student_request_mentorship_session",{
  target_enrollment_id:enrollmentId,
  requested_start:requestedAt,
  student_message:note||null
 });
 if(error) throw new Error(error.message);
 revalidatePath("/student/mentoria"); revalidatePath("/mentor/agenda");
}


export async function updateStudentGoalStatus(fd:FormData){
 const supabase=await createSupabaseServerClient();
 const {data:{user}}=await supabase.auth.getUser();
 if(!user) redirect("/login");
 const goalId=String(fd.get("goal_id")||"").trim();
 const status=String(fd.get("status")||"");
 if(!goalId||!["pending","completed"].includes(status)) throw new Error("Meta inválida.");
 const {data:goal,error:goalError}=await supabase.from("mentorship_goals").select("id,enrollment_id").eq("id",goalId).single();
 if(goalError||!goal) throw new Error("Meta não encontrada.");
 const {data:enrollment}=await supabase.from("mentorship_enrollments").select("id").eq("id",goal.enrollment_id).eq("student_id",user.id).eq("status","active").maybeSingle();
 if(!enrollment) throw new Error("Você não tem acesso a esta meta.");
 const {error}=await supabase.from("mentorship_goals").update({status,updated_at:new Date().toISOString()}).eq("id",goalId);
 if(error) throw new Error(error.message);
 revalidatePath("/student");
 revalidatePath("/student/mentoria");
}

export async function updateStudentDailyTaskStatus(fd:FormData){
 const supabase=await createSupabaseServerClient();
 const {data:{user}}=await supabase.auth.getUser();
 if(!user) redirect("/login");
 const taskId=String(fd.get("task_id")||"").trim();
 const status=String(fd.get("status")||"");
 if(!taskId||!["pending","completed"].includes(status)) throw new Error("Atividade inválida.");
 const {error}=await supabase.rpc("student_update_daily_task_status",{
  target_task_id:taskId,target_status:status
 });
 if(error) throw new Error(error.message);
 revalidatePath("/student/mentoria"); revalidatePath("/student");
}


export async function selectMentorshipMentor(fd:FormData){
 const supabase=await createSupabaseServerClient();
 const {data:{user}}=await supabase.auth.getUser();
 if(!user) redirect("/login");
 const enrollmentId=String(fd.get("enrollment_id")||"").trim();
 const mentorId=String(fd.get("mentor_id")||"").trim();
 if(!enrollmentId||!mentorId) throw new Error("Selecione um mentor disponível.");
 const {error}=await supabase.rpc("student_select_mentorship_mentor",{
  target_enrollment_id:enrollmentId,target_mentor_id:mentorId
 });
 if(error) throw new Error(error.message);
 revalidatePath("/student/mentoria");
 revalidatePath("/mentor");
 revalidatePath("/student");
}
