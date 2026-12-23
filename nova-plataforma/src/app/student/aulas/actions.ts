"use server";
import {scheduleProfessionalNotificationDelivery} from "@/lib/notifications/delivery";
import {revalidatePath} from "next/cache";
import {redirect} from "next/navigation";
import {createSupabaseServerClient} from "@/lib/supabase/server";
export async function requestPrivateLesson(fd:FormData){
 const s=await createSupabaseServerClient(); const {data:{user}}=await s.auth.getUser(); if(!user)redirect("/login");
 const teacher_id=String(fd.get("teacher_id")||""); const subject_id=String(fd.get("subject_id")||""); const student_message=String(fd.get("message")||"").trim().slice(0,1000);
 if(!teacher_id||!subject_id)redirect("/student/aulas?error=invalid");
 const date=String(fd.get("requested_time")||"");
 const starts=date?new Date(date+":00-03:00"):null;
 if(starts&&(Number.isNaN(starts.getTime())||starts.getTime()<=Date.now()))redirect("/student/aulas?subject="+subject_id+"&error=invalid");
 const {error}=await s.from("private_lesson_requests").insert({student_id:user.id,teacher_id,subject_id,student_message:student_message||null,requested_at:starts?.toISOString()||null});
 if(error)redirect("/student/aulas?subject="+subject_id+"&error=request");
 scheduleProfessionalNotificationDelivery();
 revalidatePath("/student/aulas"); revalidatePath("/professor"); redirect("/student/aulas?subject="+subject_id+"&saved=1");
}
