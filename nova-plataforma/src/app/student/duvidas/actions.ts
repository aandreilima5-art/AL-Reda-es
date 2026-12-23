"use server";
import {scheduleProfessionalNotificationDelivery} from "@/lib/notifications/delivery";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function submitGeneralQuestion(form:FormData) {
  const s=await createSupabaseServerClient();
  const {data:{user}}=await s.auth.getUser();
  if(!user)redirect("/login");
  const title=String(form.get("title")||"").trim(),question=String(form.get("question")||"").trim(),subject=String(form.get("subject_id")||"");
  if(!subject||title.length<3||title.length>140||question.length<10||question.length>5000)redirect("/student/duvidas?error=invalid");
  const {error}=await s.rpc("submit_general_question",{discipline_id:subject,question_title:title,question_body:question});
  if(error)redirect("/student/duvidas?error=send");
  scheduleProfessionalNotificationDelivery();
  revalidatePath("/student/duvidas");revalidatePath("/monitoria-interativa");revalidatePath("/admin/duvidas");
  redirect("/student/duvidas?sent=1");
}