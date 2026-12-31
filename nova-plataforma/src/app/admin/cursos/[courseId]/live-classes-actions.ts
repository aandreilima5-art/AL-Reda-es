"use server";

import { sendCoursePublicationNotice } from "@/lib/email/course-notifications";
import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";

async function requireAdmin() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Sessão expirada. Entre novamente.");
  const { data: profile, error } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (error || profile?.role !== "admin") throw new Error("Apenas administradores podem gerenciar aulas ao vivo.");
  return supabase;
}

function value(formData: FormData, key: string) {
  return String(formData.get(key) || "").trim();
}

function parseDate(value: string, offsetRaw: string, field: string) {
  if (!value) throw new Error(`Informe uma data e horário válidos para ${field}.`);
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  const offset = Number(offsetRaw);
  if (!match || !Number.isInteger(offset) || Math.abs(offset) > 840) throw new Error(`Informe uma data, horário e fuso válidos para ${field}.`);
  const [, year, month, day, hour, minute] = match;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute)) + offset * 60000);
  if (Number.isNaN(date.getTime())) throw new Error(`Informe uma data e horário válidos para ${field}.`);
  return date.toISOString();
}

function parseMeetingUrl(value: string) {
  let url: URL;
  try { url = new URL(value); } catch { throw new Error("Informe um link de reunião válido."); }
  if (url.protocol !== "https:") throw new Error("O link da aula ao vivo precisa utilizar HTTPS.");
  return url.toString();
}

export async function createLiveClass(formData: FormData) {
  const supabase = await requireAdmin();
  const courseId = value(formData, "course_id");
  const title = value(formData, "title");
  const description = value(formData, "description");
  const lessonId = value(formData, "lesson_id") || null;
  const meetingUrl = parseMeetingUrl(value(formData, "meeting_url"));
  const startsAt = parseDate(value(formData, "starts_at"), value(formData, "starts_at_timezone_offset"), "início");
  const endsAtRaw = value(formData, "ends_at");
  const endsAt = endsAtRaw ? parseDate(endsAtRaw, value(formData, "ends_at_timezone_offset"), "encerramento") : null;
  const status = value(formData, "status") || "draft";

  if (!courseId) throw new Error("Curso não informado.");
  if (!title || title.length > 160) throw new Error("Informe um título com até 160 caracteres.");
  if (endsAt && new Date(endsAt) <= new Date(startsAt)) throw new Error("O encerramento deve ser posterior ao início.");
  if (!["draft", "published", "archived"].includes(status)) throw new Error("Status inválido.");

  if (lessonId) {
    const { data: lesson, error } = await supabase
      .from("course_lessons")
      .select("id,course_modules!inner(course_id)")
      .eq("id", lessonId)
      .eq("course_modules.course_id", courseId)
      .single();
    if (error || !lesson) throw new Error("A aula selecionada não pertence a este curso.");
  }

  const { error } = await supabase.from("live_classes").insert({
    course_id: courseId,
    lesson_id: lessonId, subject_id: lessonId?null:(String(formData.get("subject_id")||"").trim()||null),
    title,
    description: description || null,
    meeting_url: meetingUrl,
    starts_at: startsAt,
    ends_at: endsAt,
    status
  });
  if (error) throw new Error(error.message);
  if(status==="published") await sendCoursePublicationNotice({courseId,title,description,kind:"aula ao vivo"});
  revalidatePath(`/admin/cursos/${courseId}`);
}

export async function updateLiveClass(formData: FormData) {
  const supabase = await requireAdmin();
  const courseId = value(formData, "course_id");
  const id = value(formData, "live_class_id");
  const title = value(formData, "title");
  const description = value(formData, "description");
  const lessonId = value(formData, "lesson_id") || null;
  const meetingUrl = parseMeetingUrl(value(formData, "meeting_url"));
  const startsAt = parseDate(value(formData, "starts_at"), value(formData, "starts_at_timezone_offset"), "início");
  const endsAtRaw = value(formData, "ends_at");
  const endsAt = endsAtRaw ? parseDate(endsAtRaw, value(formData, "ends_at_timezone_offset"), "encerramento") : null;
  const status = value(formData, "status");

  if (!courseId || !id) throw new Error("Curso ou encontro não informado.");
  if (!title || title.length > 160) throw new Error("Informe um título com até 160 caracteres.");
  if (endsAt && new Date(endsAt) <= new Date(startsAt)) throw new Error("O encerramento deve ser posterior ao início.");
  if (!["draft", "published", "archived"].includes(status)) throw new Error("Status inválido.");

  if (lessonId) {
    const { data: lesson, error } = await supabase
      .from("course_lessons")
      .select("id,course_modules!inner(course_id)")
      .eq("id", lessonId)
      .eq("course_modules.course_id", courseId)
      .single();
    if (error || !lesson) throw new Error("A aula selecionada não pertence a este curso.");
  }

  const {data:previous,error:previousError}=await supabase.from("live_classes").select("status").eq("id",id).eq("course_id",courseId).single();
  if(previousError) throw new Error(previousError.message);
  const { error } = await supabase.from("live_classes").update({
    lesson_id: lessonId, subject_id: lessonId?null:(String(formData.get("subject_id")||"").trim()||null),
    title,
    description: description || null,
    meeting_url: meetingUrl,
    starts_at: startsAt,
    ends_at: endsAt,
    status
  }).eq("id", id).eq("course_id", courseId);

  if (error) throw new Error(error.message);
  if(status==="published"&&previous?.status!=="published") await sendCoursePublicationNotice({courseId,title,description,kind:"aula ao vivo"});
  revalidatePath(`/admin/cursos/${courseId}`);
}
