"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

async function requireInteractiveMonitor() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: access } = await supabase.from("corrector_profiles")
    .select("profile_id").eq("profile_id", user.id).maybeSingle();
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  const { data: monitor } = await supabase.from("interactive_monitor_profiles").select("is_enabled").eq("profile_id", user.id).maybeSingle();
  if (monitor?.is_enabled !== true && (profile?.role !== "corrector" || !access?.profile_id)) redirect("/");
  return { supabase, user };
}

export async function createInteractiveSession(formData: FormData) {
  const { supabase, user } = await requireInteractiveMonitor();
  const title = String(formData.get("title") || "").trim();
  const description = String(formData.get("description") || "").trim();
  const startsAt = String(formData.get("starts_at") || "").trim();
  const endsAt = String(formData.get("ends_at") || "").trim();
  if (title.length < 3 || title.length > 140 || !startsAt || !endsAt) {
    redirect("/monitoria-interativa?error=invalid");
  }
  const start = new Date(startsAt + ":00-03:00");
  const end = new Date(endsAt + ":00-03:00");
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end <= start) {
    redirect("/monitoria-interativa?error=invalid");
  }
  const { error } = await supabase.from("interactive_monitoring_sessions").insert({
    title, description: description || null, starts_at: start.toISOString(),
    ends_at: end.toISOString(), created_by: user.id
  });
  if (error) redirect("/monitoria-interativa?error=save");
  revalidatePath("/monitoria-interativa");
  revalidatePath("/student/monitoria-interativa");
  redirect("/monitoria-interativa?saved=1");
}

export async function answerInteractiveQuestion(formData: FormData) {
  const { supabase, user } = await requireInteractiveMonitor();
  const questionId = String(formData.get("question_id") || "").trim();
  const answer = String(formData.get("answer") || "").trim();
  if (!questionId || answer.length < 2 || answer.length > 4000) {
    redirect("/monitoria-interativa?error=answer");
  }
  const { data: question } = await supabase.from("interactive_monitoring_questions").select("id,interactive_monitoring_sessions!inner(created_by)").eq("id", questionId).eq("interactive_monitoring_sessions.created_by", user.id).maybeSingle();
  if (!question) redirect("/monitoria-interativa?error=answer");
  const { error, data: updated } = await supabase.from("interactive_monitoring_questions")
    .update({ answer, status: "answered", answered_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq("id", questionId).eq("status", "pending").select("id").maybeSingle();
  if (error || !updated) redirect("/monitoria-interativa?error=answer");
  revalidatePath("/monitoria-interativa");
  revalidatePath("/student/monitoria-interativa");
  redirect("/monitoria-interativa?answered=1");
}

export async function saveWeeklySchedule(formData: FormData) {
  const { supabase, user } = await requireInteractiveMonitor();
  const { error } = await supabase.rpc("save_interactive_monitor_weekly_schedule", {
    target_id: user.id, discipline_id: String(formData.get("subject_id") || ""),
    day_of_week: Number(formData.get("weekday")), local_time: String(formData.get("starts_local") || ""),
    minutes: Number(formData.get("duration_minutes")), session_title: String(formData.get("title") || "").trim(),
    enabled: formData.get("is_active") === "on"
  });
  revalidatePath("/monitoria-interativa");
  revalidatePath("/student/monitoria-interativa");
  redirect("/monitoria-interativa?" + (error ? "error=schedule" : "saved=schedule"));
}

export async function completeInteractiveSession(formData: FormData) {
  const { supabase, user } = await requireInteractiveMonitor();
  const id = String(formData.get("session_id") || "");
  const { data, error } = await supabase.from("interactive_monitoring_sessions")
    .update({ status: "completed", updated_at: new Date().toISOString() })
    .eq("id", id).eq("created_by", user.id).eq("status", "scheduled").lte("ends_at", new Date().toISOString()).select("id").maybeSingle();
  revalidatePath("/monitoria-interativa");
  redirect("/monitoria-interativa?" + (error || !data ? "error=complete" : "saved=completed"));
}

export async function answerGeneralQuestion(formData: FormData) {
  const { supabase } = await requireInteractiveMonitor();
  const id=String(formData.get("question_id")||"").trim(), answer=String(formData.get("answer")||"").trim();
  if(!id||answer.length<2||answer.length>10000)redirect("/monitoria-interativa?general=error#minhas-duvidas");
  const {error}=await supabase.rpc("answer_general_question",{question_id:id,answer_body:answer});
  revalidatePath("/monitoria-interativa");revalidatePath("/student/duvidas");revalidatePath("/admin/duvidas");
  redirect("/monitoria-interativa?general="+(error?"error":"answered")+"#minhas-duvidas");
}
