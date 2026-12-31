"use server";
import {scheduleProfessionalNotificationDelivery} from "@/lib/notifications/delivery";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {formMedia} from "@/lib/supabase/monitoring-media";
import { isMonitoriaArea } from "@/lib/monitoria/areas";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function submitInteractiveQuestion(formData: FormData) {
  const submittedArea=String(formData.get("area")||"");
  const view=isMonitoriaArea(submittedArea)?"area="+submittedArea+"&":"";
  const sessionId = String(formData.get("session_id") || "").trim();
  const question = String(formData.get("question") || "").trim();
  const media=formMedia(formData);
  if (!sessionId || (!media.length && question.length < 5) || question.length > 2000) {
    redirect("/student/monitoria-interativa?"+view+"error=invalid");
  }
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (profile?.role !== "student") redirect("/");
  const { error } = await supabase.rpc("submit_interactive_question_media", {
    p_session: sessionId,p_topic:String(formData.get("topic_id")||"")||null,p_label:String(formData.get("topic_label")||""),p_media:media,
    p_question: question
  });
  if (error) redirect("/student/monitoria-interativa?"+view+"error=send");
  scheduleProfessionalNotificationDelivery();
  revalidatePath("/student/monitoria-interativa");
  revalidatePath("/admin/creditos");
  redirect("/student/monitoria-interativa?"+view+"sent=1#perguntas");
}
