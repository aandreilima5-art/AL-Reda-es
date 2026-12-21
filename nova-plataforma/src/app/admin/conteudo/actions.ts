"use server";

import { after } from "next/server";
import { dispatchDashboardNotices } from "@/lib/notifications/delivery";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

async function requireAdmin() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (profile?.role !== "admin") throw new Error("Apenas administradores podem publicar conteúdo.");
  return { supabase, user };
}

export async function saveDashboardContent(formData: FormData) {
  const { supabase, user } = await requireAdmin();
  const id = String(formData.get("id") || "").trim();
  const contentType = String(formData.get("content_type") || "");
  const title = String(formData.get("title") || "").trim();
  const body = String(formData.get("body") || "").trim();
  const startsInput = String(formData.get("starts_at") || "").trim();
  const endsInput = String(formData.get("ends_at") || "").trim();
  const courseIdInput = String(formData.get("course_id") || "").trim();
  const courseId = courseIdInput || null;
  const published = formData.get("published") === "on";
  const pinned = formData.get("pinned") === "on";
  if (!["weekly_topic", "announcement"].includes(contentType)) throw new Error("Tipo de publicação inválido.");
  if (!title || title.length > 180) throw new Error("O título deve ter até 180 caracteres.");
  if (!body || body.length > 12000) throw new Error("O conteúdo deve ter até 12.000 caracteres.");
  const startsAt = startsInput ? new Date(startsInput) : new Date();
  const endsAt = endsInput ? new Date(endsInput) : null;
  if (Number.isNaN(startsAt.getTime()) || (endsAt && Number.isNaN(endsAt.getTime()))) throw new Error("Informe datas válidas.");
  if (endsAt && endsAt <= startsAt) throw new Error("A data final precisa ser posterior à data inicial.");
  if (courseId) {
    const { data: course, error: courseError } = await supabase.from("courses").select("id").eq("id", courseId).maybeSingle();
    if (courseError || !course) throw new Error("O curso selecionado não foi encontrado.");
  }
  const payload = {
    content_type: contentType, title, body, course_id: courseId, published, pinned,
    starts_at: startsAt.toISOString(), ends_at: endsAt?.toISOString() || null,
    updated_at: new Date().toISOString()
  };
  const result = id
    ? await supabase.from("dashboard_content").update(payload).eq("id", id).select("id").single()
    : await supabase.from("dashboard_content").insert({ ...payload, created_by: user.id }).select("id").single();
  if (result.error) throw new Error(result.error.message);
  if(published&&result.data) { const postId=result.data.id; after(()=>dispatchDashboardNotices(postId)); }
  revalidatePath("/admin/conteudo");
  revalidatePath("/student");
  revalidatePath("/student/redacoes");
  redirect("/admin/conteudo?saved=1");
}

export async function deleteDashboardContent(formData: FormData) {
  const { supabase } = await requireAdmin();
  const id = String(formData.get("id") || "").trim();
  if (!id) throw new Error("Publicação não identificada.");
  const { error } = await supabase.from("dashboard_content").delete().eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/admin/conteudo");
  revalidatePath("/student");
  revalidatePath("/student/redacoes");
  redirect("/admin/conteudo?deleted=1");
}
