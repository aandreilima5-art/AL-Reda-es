"use server";

import { revalidatePath } from "next/cache";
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
  revalidatePath("/admin/cursos");
}
