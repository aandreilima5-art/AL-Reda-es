"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

function slugify(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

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
    throw new Error("Apenas administradores podem gerenciar cursos.");
  }

  return { supabase, user };
}

export async function saveCourse(formData: FormData) {
  const { supabase, user } = await requireAdmin();

  const id = String(formData.get("id") || "").trim();
  const title = String(formData.get("title") || "").trim();
  const rawSlug = String(formData.get("slug") || "").trim();
  const slug = slugify(rawSlug || title);
  const description = String(formData.get("description") || "").trim();
  const status = String(formData.get("status") || "draft");
  const isListed = formData.get("is_listed") === "on";
  const startsAtRaw = String(formData.get("starts_at") || "").trim();
  const endsAtRaw = String(formData.get("ends_at") || "").trim();

  if (!title || title.length > 120) {
    throw new Error("Informe um título com até 120 caracteres.");
  }
  if (!slug || slug.length > 140) {
    throw new Error("O endereço do curso é inválido.");
  }
  if (!["draft", "published", "archived"].includes(status)) {
    throw new Error("Status de curso inválido.");
  }

  const startsAt = startsAtRaw ? new Date(startsAtRaw).toISOString() : null;
  const endsAt = endsAtRaw ? new Date(endsAtRaw).toISOString() : null;

  if (startsAt && endsAt && new Date(endsAt) <= new Date(startsAt)) {
    throw new Error("A data de encerramento deve ser posterior ao início.");
  }

  const payload = {
    title,
    slug,
    description: description || null,
    status,
    is_listed: isListed,
    starts_at: startsAt,
    ends_at: endsAt
  };

  if (id) {
    const { error } = await supabase.from("courses").update(payload).eq("id", id);
    if (error) throw new Error(error.message);
  } else {
    const { error } = await supabase.from("courses").insert({
      ...payload,
      created_by: user.id
    });
    if (error) {
      if (error.code === "23505") throw new Error("Já existe um curso com esse endereço (slug).");
      throw new Error(error.message);
    }
  }

  revalidatePath("/admin");
  revalidateTag("public-plan-catalog");
  revalidatePath("/admin/cursos");
}

export async function saveCourseCover(formData: FormData) {
  const { supabase } = await requireAdmin();
  const courseId = String(formData.get("course_id") || "").trim();
  const file = formData.get("cover");
  if (!courseId) throw new Error("Curso não informado.");
  if (!(file instanceof File) || !file.size) throw new Error("Selecione uma imagem de capa.");
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new Error("Use JPG, PNG ou WEBP.");
  if (file.size > 8 * 1024 * 1024) throw new Error("A capa deve ter no máximo 8 MB.");
  const { data: course, error: courseError } = await supabase.from("courses").select("cover_path").eq("id", courseId).single();
  if (courseError || !course) throw new Error("Curso não encontrado.");
  const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
  const path = `covers/${courseId}/${crypto.randomUUID()}.${ext}`;
  const { error: uploadError } = await supabase.storage.from("platform-visuals").upload(path, file, { contentType: file.type, cacheControl: "3600", upsert: false });
  if (uploadError) throw new Error(uploadError.message);
  const { error } = await supabase.from("courses").update({ cover_path: path }).eq("id", courseId);
  if (error) { await supabase.storage.from("platform-visuals").remove([path]); throw new Error(error.message); }
  if (course.cover_path) await supabase.storage.from("platform-visuals").remove([course.cover_path]);
  revalidateTag("public-plan-catalog");
  revalidatePath("/admin/cursos");
  revalidatePath("/student");
  revalidatePath(`/student/cursos/${courseId}`);
  redirect("/admin/cursos?cover=updated");
}
