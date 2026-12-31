"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { sendCoursePublicationNotice } from "@/lib/email/course-notifications";

async function requireAssignedInstructor(courseId: string) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Sessão expirada. Entre novamente.");

  const { data: profile, error: profileError } = await supabase
    .from("profiles").select("role").eq("id", user.id).single();
  if (profileError || profile?.role !== "instructor") {
    throw new Error("Esta área é exclusiva para instrutores.");
  }

  const { data: assignment, error } = await supabase
    .from("course_instructors").select("course_id")
    .eq("course_id", courseId).eq("instructor_id", user.id).eq("active", true).maybeSingle();
  if (error || !assignment) throw new Error("Você não possui associação ativa com este curso.");

  return { supabase, user };
}

function field(formData: FormData, name: string) {
  return String(formData.get(name) || "").trim();
}
function publicationStatus(formData: FormData) {
  const status = field(formData, "status") || "draft";
  if (!["draft", "published", "archived"].includes(status)) throw new Error("Status inválido.");
  return status;
}
function orderValue(formData: FormData) {
  const order = Number(field(formData, "sort_order") || 0);
  if (!Number.isInteger(order) || order < 0) throw new Error("A ordem deve ser um inteiro não negativo.");
  return order;
}
function revalidate(courseId: string) {
  revalidatePath(`/instructor/cursos/${courseId}`);
  revalidatePath("/instructor");
  revalidatePath(`/student/cursos/${courseId}`);
}

export async function instructorSaveModule(formData: FormData) {
  const courseId = field(formData, "course_id");
  if (!courseId) throw new Error("Curso não informado.");
  const { supabase, user } = await requireAssignedInstructor(courseId);
  const id = field(formData, "id");
  const title = field(formData, "title");
  const description = field(formData, "description");
  if (!title || title.length > 160) throw new Error("Informe um título de até 160 caracteres.");
  const selectedStatus = publicationStatus(formData);
  const payload = { title, description: description || null, sort_order: orderValue(formData), status: selectedStatus,subject_id:field(formData,"subject_id")||null,content_category:field(formData,"content_category")||"lessons" };

  let previousStatus: string | null = null;
  if (id) {
    const { data: previous } = await supabase.from("course_modules").select("status").eq("id", id).eq("course_id", courseId).maybeSingle();
    previousStatus = previous?.status || null;
    const { error } = await supabase.from("course_modules").update(payload).eq("id", id).eq("course_id", courseId);
    if (error) throw new Error(error.message);
  } else {
    const { error } = await supabase.from("course_modules").insert({ ...payload, course_id: courseId, created_by: user.id });
    if (error) throw new Error(error.message);
  }
  if (selectedStatus === "published" && previousStatus !== "published") await sendCoursePublicationNotice({ courseId, title, description, kind: "módulo" });
  revalidate(courseId);
}

export async function instructorSaveLesson(formData: FormData) {
  const courseId = field(formData, "course_id");
  const moduleId = field(formData, "module_id");
  if (!courseId || !moduleId) throw new Error("Curso ou módulo não informado.");
  const { supabase, user } = await requireAssignedInstructor(courseId);
  const { data: moduleRow, error: moduleError } = await supabase.from("course_modules")
    .select("id").eq("id", moduleId).eq("course_id", courseId).single();
  if (moduleError || !moduleRow) throw new Error("Módulo não pertence a este curso.");

  const id = field(formData, "id");
  const title = field(formData, "title");
  const description = field(formData, "description");
  const content = field(formData, "content");
  const externalUrl = field(formData, "external_url");
  const kind = field(formData, "kind") || "video";
  if (!title || title.length > 160) throw new Error("Informe um título de até 160 caracteres.");
  if (!["video", "text", "live", "external"].includes(kind)) throw new Error("Tipo de aula inválido.");
  const durationRaw = field(formData, "duration_seconds");
  const duration = durationRaw ? Number(durationRaw) : null;
  if (duration !== null && (!Number.isInteger(duration) || duration < 0)) throw new Error("Duração inválida.");
  if (externalUrl) {
    let parsed: URL;
    try { parsed = new URL(externalUrl); } catch { throw new Error("Link externo inválido."); }
    if (parsed.protocol !== "https:") throw new Error("O link externo precisa utilizar HTTPS.");
  }

  const payload = {
    module_id: moduleId, title, description: description || null, kind,
    content: content || null, external_url: externalUrl || null,
    duration_seconds: duration, sort_order: orderValue(formData),
    status: publicationStatus(formData)
  };
  let previousStatus: string | null = null;
  if (id) {
    const { data: previous } = await supabase.from("course_lessons").select("status").eq("id", id).maybeSingle();
    previousStatus = previous?.status || null;
    const { error } = await supabase.from("course_lessons").update(payload).eq("id", id);
    if (error) throw new Error(error.message);
  } else {
    const { error } = await supabase.from("course_lessons").insert({ ...payload, created_by: user.id });
    if (error) throw new Error(error.message);
  }
  if (payload.status === "published" && previousStatus !== "published") await sendCoursePublicationNotice({ courseId, title, description, kind: "aula" });
  revalidate(courseId);
}
