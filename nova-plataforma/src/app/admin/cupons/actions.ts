"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

async function requireAdmin() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (profile?.role !== "admin") throw new Error("Apenas administradores podem gerenciar cupons.");
  return { supabase, user };
}

function readCoupon(formData: FormData) {
  const code = String(formData.get("code") || "").trim().toUpperCase();
  const discountPercent = Number(formData.get("discount_percent"));
  const rawLimit = String(formData.get("max_redemptions") || "").trim();
  const maxRedemptions = rawLimit ? Number(rawLimit) : null;
  const isActive = formData.get("is_active") === "on";
  if (!/^[A-Z0-9_-]{3,40}$/.test(code)) throw new Error("Use de 3 a 40 caracteres: letras, números, hífen ou sublinhado.");
  if (!Number.isInteger(discountPercent) || discountPercent < 1 || discountPercent > 100) throw new Error("O desconto deve ser um número inteiro entre 1% e 100%.");
  if (maxRedemptions !== null && (!Number.isInteger(maxRedemptions) || maxRedemptions < 1 || maxRedemptions > 100000)) throw new Error("Limite de utilizações inválido.");
  return { code, discount_percent: discountPercent, max_redemptions: maxRedemptions, is_active: isActive };
}

export async function createDiscountCoupon(formData: FormData) {
  const { supabase, user } = await requireAdmin();
  const payload = readCoupon(formData);
  const { error } = await supabase.from("discount_coupons").insert({ ...payload, created_by: user.id });
  if (error) throw new Error(error.message.includes("duplicate") ? "Esse código já existe." : error.message);
  revalidatePath("/admin/cupons");
  redirect("/admin/cupons?saved=1");
}

export async function updateDiscountCoupon(formData: FormData) {
  const { supabase } = await requireAdmin();
  const id = String(formData.get("id") || "");
  if (!id) throw new Error("Cupom não identificado.");
  const payload = readCoupon(formData);
  const { error } = await supabase.from("discount_coupons").update(payload).eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/admin/cupons");
  redirect("/admin/cupons?saved=1");
}
