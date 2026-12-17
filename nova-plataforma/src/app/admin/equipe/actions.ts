"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

async function requireAdmin() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (profile?.role !== "admin") throw new Error("Apenas administradores podem gerenciar a equipe.");
  return supabase;
}

function readPosition(value: FormDataEntryValue | null, fallback: number) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(0, Math.min(100, Math.round(parsed))) : fallback;
}

export async function saveTeamMember(formData: FormData) {
  const supabase = await requireAdmin();
  const id = String(formData.get("id") || "");
  const name = String(formData.get("name") || "").trim().slice(0, 120);
  const roleTitle = String(formData.get("role_title") || "").trim().slice(0, 160);
  const responsibilities = String(formData.get("responsibilities") || "").trim().slice(0, 500);
  const bio = String(formData.get("bio") || "").trim().slice(0, 5000);
  const photo = formData.get("photo");
  const published = formData.get("is_published") === "on";
  if (!name || !roleTitle) throw new Error("Informe o nome e as atribuições/cargo.");
  if (photo instanceof File && photo.size > 0 && !["image/jpeg", "image/png", "image/webp"].includes(photo.type)) {
    throw new Error("A foto deve estar em JPG, PNG ou WEBP.");
  }
  if (photo instanceof File && photo.size > 5 * 1024 * 1024) throw new Error("A foto deve ter no máximo 5 MB.");

  let photoPath: string | undefined;
  if (photo instanceof File && photo.size > 0) {
    const ext = photo.type === "image/png" ? "png" : photo.type === "image/webp" ? "webp" : "jpg";
    photoPath = crypto.randomUUID() + "." + ext;
    const { error } = await supabase.storage.from("team-profiles").upload(photoPath, photo, {
      contentType: photo.type, cacheControl: "3600", upsert: false
    });
    if (error) throw new Error("Não foi possível enviar a foto: " + error.message);
  }

  const values: Record<string, unknown> = {
    name, role_title: roleTitle, responsibilities, bio, is_published: published,
    photo_position_x: readPosition(formData.get("photo_position_x"), 50),
    photo_position_y: readPosition(formData.get("photo_position_y"), 50),
    updated_at: new Date().toISOString()
  };
  if (photoPath) values.photo_path = photoPath;

  let oldPhotoPath: string | null = null;
  if (id) {
    const { data: old } = await supabase.from("team_profiles").select("photo_path").eq("id", id).maybeSingle();
    oldPhotoPath = old?.photo_path || null;
    const { error } = await supabase.from("team_profiles").update(values).eq("id", id);
    if (error) {
      if (photoPath) await supabase.storage.from("team-profiles").remove([photoPath]);
      throw new Error(error.message);
    }
  } else {
    const { data: last } = await supabase.from("team_profiles").select("sort_order").order("sort_order", { ascending: false }).limit(1).maybeSingle();
    const { error } = await supabase.from("team_profiles").insert({ ...values, sort_order: (last?.sort_order ?? -1) + 1 });
    if (error) {
      if (photoPath) await supabase.storage.from("team-profiles").remove([photoPath]);
      throw new Error(error.message);
    }
  }
  if (photoPath && oldPhotoPath) await supabase.storage.from("team-profiles").remove([oldPhotoPath]);
  revalidatePath("/sobre-nos");
  revalidatePath("/admin/equipe");
  redirect("/admin/equipe?saved=1");
}

export async function deleteTeamMember(formData: FormData) {
  const supabase = await requireAdmin();
  const id = String(formData.get("id") || "");
  if (!id) throw new Error("Integrante inválido.");
  const { data } = await supabase.from("team_profiles").select("photo_path").eq("id", id).maybeSingle();
  const { error } = await supabase.from("team_profiles").delete().eq("id", id);
  if (error) throw new Error(error.message);
  if (data?.photo_path) await supabase.storage.from("team-profiles").remove([data.photo_path]);
  revalidatePath("/sobre-nos");
  revalidatePath("/admin/equipe");
  redirect("/admin/equipe?deleted=1");
}

export async function moveTeamMember(formData: FormData) {
  const supabase = await requireAdmin();
  const id = String(formData.get("id") || "");
  const direction = String(formData.get("direction") || "");
  if (!id || !["up", "down"].includes(direction)) throw new Error("Movimentação inválida.");
  const { data: rows, error } = await supabase.from("team_profiles").select("id,sort_order").order("sort_order").order("created_at");
  if (error) throw new Error(error.message);
  const index = (rows || []).findIndex((row: any) => row.id === id);
  const other = rows?.[index + (direction === "up" ? -1 : 1)];
  if (index < 0 || !other) redirect("/admin/equipe");
  const current = rows![index];
  const { error: firstError } = await supabase.from("team_profiles").update({ sort_order: other.sort_order }).eq("id", current.id);
  if (firstError) throw new Error(firstError.message);
  const { error: secondError } = await supabase.from("team_profiles").update({ sort_order: current.sort_order }).eq("id", other.id);
  if (secondError) throw new Error(secondError.message);
  revalidatePath("/sobre-nos");
  revalidatePath("/admin/equipe");
  redirect("/admin/equipe");
}
