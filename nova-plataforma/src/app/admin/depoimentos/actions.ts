"use server";
import { revalidatePath, revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

async function requireAdmin() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (profile?.role !== "admin") throw new Error("Apenas administradores podem gerenciar depoimentos.");
  return supabase;
}

export async function createTestimonial(formData: FormData) {
  const supabase = await requireAdmin();
  const studentName = String(formData.get("student_name") || "").trim();
  const courseName = String(formData.get("course_name") || "").trim();
  const feedback = String(formData.get("feedback") || "").trim();
  const scoreLabel = String(formData.get("score_label") || "").trim();
  const photo = formData.get("photo");
  if (!studentName || !feedback) throw new Error("Informe o nome e o depoimento.");
  if (!(photo instanceof File) || !photo.size) throw new Error("Selecione uma foto do aluno.");
  if (!["image/jpeg", "image/png", "image/webp"].includes(photo.type)) throw new Error("A foto deve ser JPG, PNG ou WEBP.");
  if (photo.size > 5 * 1024 * 1024) throw new Error("A foto deve ter no máximo 5 MB.");
  const extension = photo.type === "image/png" ? "png" : photo.type === "image/webp" ? "webp" : "jpg";
  const path = `${crypto.randomUUID()}.${extension}`;
  const { error: uploadError } = await supabase.storage.from("student-testimonials").upload(path, photo, { contentType: photo.type, cacheControl: "3600" });
  if (uploadError) throw new Error(uploadError.message);
  const { error } = await supabase.from("student_testimonials").insert({
    student_name: studentName,
    course_name: courseName || null,
    feedback,
    score_label: scoreLabel || null,
    photo_path: path,
    show_home: formData.get("show_home") === "on",
    show_login: formData.get("show_login") === "on",
    is_published: formData.get("is_published") === "on"
  });
  if (error) {
    await supabase.storage.from("student-testimonials").remove([path]);
    throw new Error(error.message);
  }
  revalidateTag("public-testimonials");
  revalidatePath("/");
  revalidatePath("/login");
  revalidatePath("/admin/depoimentos");
  redirect("/admin/depoimentos?saved=1");
}

export async function deleteTestimonial(formData: FormData) {
  const supabase = await requireAdmin();
  const id = String(formData.get("id") || "");
  const { data } = await supabase.from("student_testimonials").select("photo_path").eq("id", id).maybeSingle();
  const { error } = await supabase.from("student_testimonials").delete().eq("id", id);
  if (error) throw new Error(error.message);
  if (data?.photo_path) await supabase.storage.from("student-testimonials").remove([data.photo_path]);
  revalidateTag("public-testimonials");
  revalidatePath("/");
  revalidatePath("/login");
  revalidatePath("/admin/depoimentos");
  redirect("/admin/depoimentos?deleted=1");
}

export async function toggleTestimonial(formData: FormData) {
  const supabase = await requireAdmin();
  const id = String(formData.get("id") || "");
  const published = String(formData.get("published")) === "true";
  const { error } = await supabase.from("student_testimonials").update({ is_published: !published, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) throw new Error(error.message);
  revalidateTag("public-testimonials");
  revalidatePath("/");
  revalidatePath("/login");
  revalidatePath("/admin/depoimentos");
  redirect("/admin/depoimentos");
}
