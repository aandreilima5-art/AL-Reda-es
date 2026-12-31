"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { sendCoursePublicationNotice } from "@/lib/email/course-notifications";

async function authorize(courseId: string) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Sessão expirada. Entre novamente.");
  const { data: profile, error: profileError } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (profileError || profile?.role !== "instructor") throw new Error("Área exclusiva para instrutores.");
  const { data: assignment, error } = await supabase.from("course_instructors").select("course_id")
    .eq("course_id", courseId).eq("instructor_id", user.id).eq("active", true).maybeSingle();
  if (error || !assignment) throw new Error("Você não possui associação ativa com este curso.");
  return { supabase, user };
}
function field(data: FormData, key: string) { return String(data.get(key) || "").trim(); }
function dateValue(raw: string, offsetRaw: string, label: string) {
  if (!raw) throw new Error(`Informe data e horário de ${label}.`);
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(raw);
  const offset = Number(offsetRaw);
  if (!match || !Number.isInteger(offset) || Math.abs(offset) > 840) throw new Error(`Data, horário ou fuso inválido para ${label}.`);
  const [, y, mo, d, h, mi] = match;
  const days = new Date(Date.UTC(+y, +mo, 0)).getUTCDate();
  if (+mo < 1 || +mo > 12 || +d < 1 || +d > days || +h > 23 || +mi > 59) {
    throw new Error(`Data ou horário inválido para ${label}.`);
  }
  return new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi) + offset * 60000).toISOString();
}
function meetingUrl(raw: string) {
  let url: URL;
  try { url = new URL(raw); } catch { throw new Error("Informe um link de reunião válido."); }
  if (url.protocol !== "https:") throw new Error("O link da aula ao vivo precisa utilizar HTTPS.");
  return url.toString();
}
async function validateLesson(supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>, courseId: string, lessonId: string) {
  if (!lessonId) return null;
  const { data, error } = await supabase.from("course_lessons").select("id,course_modules!inner(course_id)")
    .eq("id", lessonId).eq("course_modules.course_id", courseId).single();
  if (error || !data) throw new Error("A aula selecionada não pertence a este curso.");
  return lessonId;
}
function revalidate(courseId: string) { revalidatePath(`/instructor/cursos/${courseId}`); }

export async function instructorCreateLiveClass(formData: FormData) {
  const courseId = field(formData, "course_id");
  const title = field(formData, "title");
  if (!courseId || !title || title.length > 160) throw new Error("Informe curso e título válido (até 160 caracteres).");
  const { supabase, user } = await authorize(courseId);
  const startsAt = dateValue(field(formData, "starts_at"), field(formData, "timezone_offset"), "início");
  const endsRaw = field(formData, "ends_at");
  const endsAt = endsRaw ? dateValue(endsRaw, field(formData, "timezone_offset"), "encerramento") : null;
  if (endsAt && new Date(endsAt) <= new Date(startsAt)) throw new Error("O encerramento deve ser posterior ao início.");
  const status = field(formData, "status") || "draft";
  if (!["draft", "published", "archived"].includes(status)) throw new Error("Status inválido.");
  const lessonId = await validateLesson(supabase, courseId, field(formData, "lesson_id"));
  const { error } = await supabase.from("live_classes").insert({
    course_id: courseId, lesson_id: lessonId, subject_id: lessonId?null:(String(formData.get("subject_id")||"").trim()||null), title, description: field(formData, "description") || null,
    meeting_url: meetingUrl(field(formData, "meeting_url")), starts_at: startsAt, ends_at: endsAt,
    status, created_by: user.id
  });
  if (error) throw new Error(error.message);
  if (status === "published") await sendCoursePublicationNotice({ courseId, title, description: field(formData, "description"), kind: "aula ao vivo" });
  revalidate(courseId);
}

export async function instructorUpdateLiveClass(formData: FormData) {
  const courseId = field(formData, "course_id");
  const id = field(formData, "live_class_id");
  const title = field(formData, "title");
  if (!courseId || !id || !title || title.length > 160) throw new Error("Dados do encontro inválidos.");
  const { supabase } = await authorize(courseId);
  const startsAt = dateValue(field(formData, "starts_at"), field(formData, "timezone_offset"), "início");
  const endsRaw = field(formData, "ends_at");
  const endsAt = endsRaw ? dateValue(endsRaw, field(formData, "timezone_offset"), "encerramento") : null;
  if (endsAt && new Date(endsAt) <= new Date(startsAt)) throw new Error("O encerramento deve ser posterior ao início.");
  const status = field(formData, "status") || "draft";
  if (!["draft", "published", "archived"].includes(status)) throw new Error("Status inválido.");
  const lessonId = await validateLesson(supabase, courseId, field(formData, "lesson_id"));
  const { data: previous } = await supabase.from("live_classes").select("status").eq("id", id).eq("course_id", courseId).maybeSingle();
  const { error } = await supabase.from("live_classes").update({
    lesson_id: lessonId, subject_id: lessonId?null:(String(formData.get("subject_id")||"").trim()||null), title, description: field(formData, "description") || null,
    meeting_url: meetingUrl(field(formData, "meeting_url")), starts_at: startsAt, ends_at: endsAt, status
  }).eq("id", id).eq("course_id", courseId);
  if (error) throw new Error(error.message);
  if (status === "published" && previous?.status !== "published") await sendCoursePublicationNotice({ courseId, title, description: field(formData, "description"), kind: "aula ao vivo" });
  revalidate(courseId);
}
