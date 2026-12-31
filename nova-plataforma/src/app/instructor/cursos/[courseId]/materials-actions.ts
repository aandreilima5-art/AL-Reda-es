"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { sendCoursePublicationNotice } from "@/lib/email/course-notifications";

const MAX_FILE_SIZE = 25 * 1024 * 1024;
const ALLOWED_TYPES = new Set([
  "application/pdf", "image/jpeg", "image/png", "text/plain",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
]);

async function requireInstructor(courseId: string) {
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
function status(data: FormData) {
  const value = field(data, "status") || "draft";
  if (!["draft", "published", "archived"].includes(value)) throw new Error("Status inválido.");
  return value;
}
function safeName(name: string) {
  return name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9._-]+/g, "-").slice(-100) || "arquivo";
}
async function validateLesson(supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>, courseId: string, lessonId: string) {
  if (!lessonId) return null;
  const { data, error } = await supabase.from("course_lessons").select("id,course_modules!inner(course_id)")
    .eq("id", lessonId).eq("course_modules.course_id", courseId).single();
  if (error || !data) throw new Error("A aula selecionada não pertence a este curso.");
  return lessonId;
}

export async function instructorCreateMaterial(formData: FormData) {
  const courseId = field(formData, "course_id");
  const title = field(formData, "title");
  if (!courseId || !title || title.length > 160) throw new Error("Informe curso e título válido (até 160 caracteres).");
  const { supabase, user } = await requireInstructor(courseId);
  const lessonId = await validateLesson(supabase, courseId, field(formData, "lesson_id"));
  const externalUrl = field(formData, "external_url");
  const entry = formData.get("file");
  const file = entry instanceof File && entry.size > 0 ? entry : null;
  if (!file && !externalUrl) throw new Error("Anexe um arquivo ou informe um link HTTPS.");
  if (file && (file.size > MAX_FILE_SIZE || !ALLOWED_TYPES.has(file.type))) throw new Error("Arquivo inválido. Limite de 25 MB; formatos: PDF, JPG, PNG, TXT, DOC e DOCX.");
  if (externalUrl) {
    let url: URL;
    try { url = new URL(externalUrl); } catch { throw new Error("Link externo inválido."); }
    if (url.protocol !== "https:") throw new Error("O link externo precisa utilizar HTTPS.");
  }

  let storagePath: string | null = null;
  if (file) {
    storagePath = `${courseId}/${crypto.randomUUID()}-${safeName(file.name)}`;
    const { error } = await supabase.storage.from("course-materials").upload(storagePath, file, { contentType: file.type, upsert: false });
    if (error) throw new Error(`Falha no envio: ${error.message}`);
  }
  const selectedStatus = status(formData);
  const { error } = await supabase.from("course_materials").insert({
    course_id: courseId, lesson_id: lessonId, subject_id: lessonId?null:(String(formData.get("subject_id")||"").trim()||null), title, description: field(formData, "description") || null,
    storage_path: storagePath, external_url: externalUrl || null, mime_type: file?.type || null,
    file_size_bytes: file?.size || null, status: selectedStatus, created_by: user.id
  });
  if (error) {
    if (storagePath) await supabase.storage.from("course-materials").remove([storagePath]);
    throw new Error(`Não foi possível registrar o material: ${error.message}`);
  }
  if (selectedStatus === "published") await sendCoursePublicationNotice({ courseId, title, description: field(formData, "description"), kind: "material" });
  revalidatePath(`/instructor/cursos/${courseId}`);
}

export async function instructorUpdateMaterial(formData: FormData) {
  const courseId = field(formData, "course_id");
  const materialId = field(formData, "material_id");
  const title = field(formData, "title");
  if (!courseId || !materialId || !title || title.length > 160) throw new Error("Dados do material inválidos.");
  const { supabase } = await requireInstructor(courseId);
  const lessonId = await validateLesson(supabase, courseId, field(formData, "lesson_id"));
  const nextStatus = status(formData);
  const { data: previous } = await supabase.from("course_materials").select("status").eq("id", materialId).eq("course_id", courseId).maybeSingle();
  const { error } = await supabase.from("course_materials").update({
    title, description: field(formData, "description") || null, lesson_id: lessonId, subject_id: lessonId?null:(String(formData.get("subject_id")||"").trim()||null), status: nextStatus
  }).eq("id", materialId).eq("course_id", courseId);
  if (error) throw new Error(error.message);
  if (nextStatus === "published" && previous?.status !== "published") await sendCoursePublicationNotice({ courseId, title, description: field(formData, "description"), kind: "material" });
  revalidatePath(`/instructor/cursos/${courseId}`);
}
