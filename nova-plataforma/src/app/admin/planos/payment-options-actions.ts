"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type OptionCode = "monthly_recurring" | "annual_recurring" | "annual_installment" | "annual_upfront";

async function requireAdmin() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (profile?.role !== "admin") throw new Error("Apenas administradores podem configurar modalidades.");
  return supabase;
}

function parseOption(formData: FormData) {
  const productId = String(formData.get("product_id") || "").trim();
  const code = String(formData.get("code") || "") as OptionCode;
  const title = String(formData.get("title") || "").trim();
  const originalPrice = Number(String(formData.get("original_price") || "").replace(",", "."));
  const isOnSale = formData.get("is_on_sale") === "on";
  const saleRaw = String(formData.get("sale_price") || "").trim();
  const salePrice = saleRaw ? Number(saleRaw.replace(",", ".")) : null;
  const credits = Number(formData.get("monthly_mentorship_credits"));
  const installmentCount = code === "annual_installment" ? Number(formData.get("installment_count")) : null;
  const active = formData.get("is_active") === "on";
  if (!productId || !["monthly_recurring", "annual_recurring", "annual_installment", "annual_upfront"].includes(code)) throw new Error("Plano ou modalidade inválida.");
  if (!title || title.length > 100) throw new Error("Informe o nome da modalidade (até 100 caracteres).");
  if (!Number.isFinite(originalPrice) || originalPrice <= 0 || originalPrice > 99999) throw new Error("Informe o preço normal da modalidade.");
  if (isOnSale && (!salePrice || !Number.isFinite(salePrice) || salePrice <= 0 || salePrice >= originalPrice)) throw new Error("O preço promocional precisa ser menor que o preço normal.");
  if (!isOnSale && saleRaw && (!Number.isFinite(salePrice as number) || (salePrice as number) <= 0 || (salePrice as number) >= originalPrice)) throw new Error("O preço promocional precisa ser menor que o preço normal.");
  if (!Number.isInteger(credits) || credits < 0 || credits > 100) throw new Error("Informe os créditos mensais de mentoria (0 a 100).");
  if (code === "annual_installment" && (!Number.isInteger(installmentCount) || (installmentCount as number) < 2 || (installmentCount as number) > 12)) throw new Error("Escolha de 2 a 12 parcelas.");
  return {
    product_id: productId,
    code,
    title,
    original_price: originalPrice,
    is_on_sale: isOnSale,
    sale_price: isOnSale ? salePrice : null,
    price: isOnSale ? salePrice : originalPrice,
    payment_methods: ["CREDIT_CARD"],
    commitment_months: code === "monthly_recurring" ? 1 : 12,
    monthly_mentorship_credits: credits,
    installment_count: installmentCount,
    requires_contract: code !== "monthly_recurring",
    is_active: active
  };
}

export async function saveMentorshipPaymentOption(formData: FormData) {
  const supabase = await requireAdmin();
  const option = parseOption(formData);
  const { data: product, error: productError } = await supabase.from("billing_products")
    .select("id,mentorship_credits,display_location")
    .eq("id", option.product_id).single();
  if (productError || !product || product.mentorship_credits < 1 || !["mentoria", "both"].includes(product.display_location)) {
    throw new Error("A modalidade só pode ser vinculada a um plano ativo para mentoria com créditos de mentoria.");
  }
  const { error } = await supabase.from("billing_product_payment_options")
    .upsert(option, { onConflict: "product_id,code" });
  if (error) throw new Error(error.message);
  revalidatePath("/admin/planos");
  revalidatePath("/planos/mentoria");
  redirect("/admin/planos?payment_option_saved=1");
}

export async function toggleMentorshipPaymentOption(formData: FormData) {
  const supabase = await requireAdmin();
  const id = String(formData.get("option_id") || "").trim();
  const active = formData.get("active") === "true";
  if (!id) throw new Error("Modalidade não identificada.");
  const { error } = await supabase.from("billing_product_payment_options").update({ is_active: active }).eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/admin/planos");
  revalidatePath("/planos/mentoria");
  redirect("/admin/planos?payment_option_saved=1");
}
