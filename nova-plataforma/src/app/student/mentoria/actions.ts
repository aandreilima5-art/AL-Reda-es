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
