"use server";
import {scheduleProfessionalNotificationDelivery} from "@/lib/notifications/delivery";
import {revalidatePath} from "next/cache";
import {redirect} from "next/navigation";
import {createSupabaseServerClient} from "@/lib/supabase/server";
export async function respondPrivateLesson(fd:FormData){
 const s=await createSupabaseServerClient(); const {data:{user}}=await s.auth.getUser(); if(!user)redirect("/login");
 const id=String(fd.get("request_id")||""); const status=String(fd.get("status")||"");
 if(!id||!["accepted","declined"].includes(status))redirect("/professor?error=invalid");
 const {data:access}=await s.from("private_teacher_profiles").select("is_enabled").eq("profile_id",user.id).maybeSingle();
 if(access?.is_enabled!==true)redirect("/profissional");
 const {error}=await s.from("private_lesson_requests").update({status,updated_at:new Date().toISOString()}).eq("id",id).eq("teacher_id",user.id).eq("status","pending");
 if(error)redirect("/professor?error=save");
 scheduleProfessionalNotificationDelivery();
 revalidatePath("/professor"); redirect("/professor?saved=1");
}
