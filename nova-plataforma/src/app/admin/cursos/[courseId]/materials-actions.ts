"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { sendCoursePublicationNotice } from "@/lib/email/course-notifications";

const MAX_FILE_SIZE = 25 * 1024 * 1024;
const ALLOWED_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "text/plain",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
]);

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
    throw new Error("Apenas administradores podem gerenciar materiais nesta etapa.");
  }
  return supabase;
}

function readText(formData: FormData, key: string) {
  return String(formData.get(key) || "").trim();
}

function readStatus(formData: FormData) {
  const status = readText(formData, "status") || "draft";
  if (!["draft", "published", "archived"].includes(status)) {
    throw new Error("Status de publicação inválido.");
  }
  return status;
}

async function validateCourseLesson(supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>, courseId: string, lessonId: string) {
  if (!lessonId) return null;
  const { data: lesson, error } = await supabase
    .from("course_lessons")
    .select("id,course_modules!inner(course_id)")
    .eq("id", lessonId)
    .eq("course_modules.course_id", courseId)
    .single();

  if (error || !lesson) throw new Error("A aula selecionada não pertence a este curso.");
  return lessonId;
}

function safeFileName(name: string) {
  const cleaned = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(-100);
  return cleaned || "arquivo";
}

export async function createCourseMaterial(formData: FormData) {
  const supabase = await requireAdmin();
  const courseId = readText(formData, "course_id");
  const title = readText(formData, "title");
  const description = readText(formData, "description");
  const lessonId = readText(formData, "lesson_id");
  const externalUrl = readText(formData, "external_url");
  const status = readStatus(formData);

  if (!courseId) throw new Error("Curso não informado.");
  if (!title || title.length > 160) throw new Error("Informe um título com até 160 caracteres.");

  const validatedLessonId = await validateCourseLesson(supabase, courseId, lessonId);
  const fileEntry = formData.get("file");
  const file = fileEntry instanceof File && fileEntry.size > 0 ? fileEntry : null;

  if (!file && !externalUrl) throw new Error("Anexe um arquivo ou informe um link externo.");
  if (file && file.size > MAX_FILE_SIZE) throw new Error("O arquivo ultrapassa o limite de 25 MB.");
  if (file && !ALLOWED_TYPES.has(file.type)) throw new Error("Formato não permitido. Use PDF, JPG, PNG, TXT, DOC ou DOCX.");

  let storagePath: string | null = null;
  let mimeType: string | null = null;
  let fileSize: number | null = null;

  if (externalUrl) {
    let parsed: URL;
    try { parsed = new URL(externalUrl); } catch { throw new Error("Informe um link válido."); }
    if (parsed.protocol !== "https:") throw new Error("O link externo precisa utilizar HTTPS.");
  }

  if (file) {
    storagePath = `${courseId}/${crypto.randomUUID()}-${safeFileName(file.name)}`;
    mimeType = file.type;
    fileSize = file.size;

    const { error: uploadError } = await supabase.storage
      .from("course-materials")
      .upload(storagePath, file, { contentType: file.type, upsert: false });

    if (uploadError) throw new Error(`Falha ao enviar arquivo: ${uploadError.message}`);
  }

  const { data: insertedMaterial, error: insertError } = await supabase
    .from("course_materials")
    .insert({
      course_id: courseId,
      lesson_id: validatedLessonId, subject_id: validatedLessonId?null:(String(formData.get("subject_id")||"").trim()||null),
      title,
      description: description || null,
      storage_path: storagePath,
      external_url: externalUrl || null,
      mime_type: mimeType,
      file_size_bytes: fileSize,
      status
    })
    .select("id, status")
    .single();

  if (insertError || !insertedMaterial) {
    if (storagePath) await supabase.storage.from("course-materials").remove([storagePath]);
    throw new Error(`Não foi possível registrar o material: ${insertError?.message || "o banco não confirmou a gravação"}`);
  }
  if (insertedMaterial.status !== status) {
    throw new Error("O material foi criado, mas o status retornou diferente do escolhido. Verifique as regras ou gatilhos do banco de dados.");
  }

  if (status === "published") {
    await sendCoursePublicationNotice({ courseId, title, description, kind: "material" });
  }
  revalidatePath(`/admin/cursos/${courseId}`);
}

export async function updateCourseMaterial(formData: FormData) {
  const supabase = await requireAdmin();
  const courseId = readText(formData, "course_id");
  const materialId = readText(formData, "material_id");
  const title = readText(formData, "title");
  const description = readText(formData, "description");
  const lessonId = readText(formData, "lesson_id");
  const status = readStatus(formData);

  if (!courseId || !materialId) throw new Error("Material ou curso não informado.");
  if (!title || title.length > 160) throw new Error("Informe um título com até 160 caracteres.");

  const validatedLessonId = await validateCourseLesson(supabase, courseId, lessonId);
  const { data: previous } = await supabase.from("course_materials").select("status").eq("id", materialId).eq("course_id", courseId).maybeSingle();
  const { data, error } = await supabase
    .from("course_materials")
    .update({
      title,
      description: description || null,
      lesson_id: validatedLessonId, subject_id: validatedLessonId?null:(String(formData.get("subject_id")||"").trim()||null),
      status
    })
    .eq("id", materialId)
    .eq("course_id", courseId)
    .select("id, status")
    .maybeSingle();

  if (error) throw new Error(`Não foi possível atualizar o material: ${error.message}`);
  if (!data) {
    throw new Error("O Supabase não confirmou a atualização do material. Nenhum registro foi alterado. Verifique as permissões de acesso (RLS) da tabela course_materials.");
  }
  if (data.status !== status) {
    throw new Error("O material foi localizado, mas o status salvo retornou diferente do escolhido. Verifique as regras ou gatilhos do banco de dados.");
  }
  if (status === "published" && previous?.status !== "published") {
    await sendCoursePublicationNotice({ courseId, title, description, kind: "material" });
  }
  revalidatePath(`/admin/cursos/${courseId}`);
}
