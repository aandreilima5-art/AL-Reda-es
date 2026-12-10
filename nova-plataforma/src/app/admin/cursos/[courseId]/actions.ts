"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";

async function requireAdmin() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Sessão expirada. Entre novamente.");

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  if (error || profile?.role !== "admin") {
    throw new Error("Apenas administradores podem gerenciar o conteúdo dos cursos.");
  }
  return supabase;
}

function getCourseId(formData: FormData) {
  const courseId = String(formData.get("course_id") || "").trim();
  if (!courseId) throw new Error("Curso não informado.");
  return courseId;
}

function getStatus(formData: FormData) {
  const status = String(formData.get("status") || "draft");
  if (!["draft", "published", "archived"].includes(status)) {
    throw new Error("Status de publicação inválido.");
  }
  return status;
}

export async function saveModule(formData: FormData) {
  const supabase = await requireAdmin();
  const courseId = getCourseId(formData);
  const id = String(formData.get("id") || "").trim();
  const title = String(formData.get("title") || "").trim();
  const description = String(formData.get("description") || "").trim();
  const sortOrder = Number(formData.get("sort_order") || 0);
  const status = getStatus(formData);

  if (!title || title.length > 160) throw new Error("Informe o título do módulo (até 160 caracteres).");
  if (!Number.isInteger(sortOrder) || sortOrder < 0) throw new Error("A ordem deve ser um número inteiro não negativo.");

  const payload = { title, description: description || null, sort_order: sortOrder, status };

  if (id) {
    const { error } = await supabase.from("course_modules").update(payload).eq("id", id).eq("course_id", courseId);
    if (error) throw new Error(error.message);
  } else {
    const { error } = await supabase.from("course_modules").insert({ ...payload, course_id: courseId });
    if (error) throw new Error(error.message);
  }

  revalidatePath(`/admin/cursos/${courseId}`);
  revalidatePath("/admin/cursos");
}

export async function saveLesson(formData: FormData) {
  const supabase = await requireAdmin();
  const courseId = getCourseId(formData);
  const id = String(formData.get("id") || "").trim();
  const moduleId = String(formData.get("module_id") || "").trim();
  const title = String(formData.get("title") || "").trim();
  const description = String(formData.get("description") || "").trim();
  const kind = String(formData.get("kind") || "video");
  const content = String(formData.get("content") || "").trim();
  const externalUrl = String(formData.get("external_url") || "").trim();
  const durationRaw = String(formData.get("duration_seconds") || "").trim();
  const sortOrder = Number(formData.get("sort_order") || 0);
  const status = getStatus(formData);

  if (!moduleId) throw new Error("Selecione um módulo para a aula.");
  if (!title || title.length > 160) throw new Error("Informe o título da aula (até 160 caracteres).");
  if (!["video", "text", "live", "external"].includes(kind)) throw new Error("Tipo de aula inválido.");
  if (!Number.isInteger(sortOrder) || sortOrder < 0) throw new Error("A ordem deve ser um número inteiro não negativo.");

  const duration = durationRaw ? Number(durationRaw) : null;
  if (duration !== null && (!Number.isInteger(duration) || duration < 0)) {
    throw new Error("A duração deve ser um número inteiro não negativo.");
  }

  const { data: moduleRow, error: moduleError } = await supabase
    .from("course_modules")
    .select("id")
    .eq("id", moduleId)
    .eq("course_id", courseId)
    .single();
  if (moduleError || !moduleRow) throw new Error("O módulo selecionado não pertence a este curso.");

  const payload = {
    module_id: moduleId,
    title,
    description: description || null,
    kind,
    content: content || null,
    external_url: externalUrl || null,
    duration_seconds: duration,
    sort_order: sortOrder,
    status
  };

  if (id) {
    const { error } = await supabase.from("course_lessons").update(payload).eq("id", id);
    if (error) throw new Error(error.message);
  } else {
    const { error } = await supabase.from("course_lessons").insert(payload);
    if (error) throw new Error(error.message);
  }

  revalidatePath(`/admin/cursos/${courseId}`);
  revalidatePath("/admin/cursos");
}
