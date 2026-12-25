"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type OptionCode = "monthly_recurring" | "annual_recurring" | "annual_installment" | "annual_upfront";
const validCodes: OptionCode[] = ["monthly_recurring", "annual_recurring", "annual_installment", "annual_upfront"];

async function requireAdmin() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (profile?.role !== "admin") throw new Error("Apenas administradores podem configurar modalidades.");
  return supabase;
}

export async function saveMentorshipPaymentOptions(formData: FormData) {
  const supabase = await requireAdmin();
  const productId = String(formData.get("product_id") || "").trim();
  const raw = String(formData.get("options_json") || "[]");
  if (!productId) throw new Error("Plano não identificado.");

  let submitted: Array<Record<string, unknown>>;
  try {
    submitted = JSON.parse(raw);
  } catch {
    throw new Error("Não foi possível ler as modalidades. Atualize a página e tente novamente.");
  }
  if (!Array.isArray(submitted) || submitted.length > 4) {
    throw new Error("A lista de modalidades enviada é inválida.");
  }

  const seen = new Set<string>();
  const options = submitted.map((item) => {
    const code = String(item.code || "") as OptionCode;
    const title = String(item.title || "").trim();
    const originalPrice = Number(String(item.original_price || "").replace(",", "."));
    const credits = Number(item.monthly_mentorship_credits);
    const isOnSale = item.is_on_sale === true;
    const salePriceRaw = String(item.sale_price || "").trim();
    const salePrice = salePriceRaw ? Number(salePriceRaw.replace(",", ".")) : null;
    const installmentCount = code === "annual_installment" ? Number(item.installment_count) : null;
    if (!validCodes.includes(code) || seen.has(code)) throw new Error("Cada modalidade pode aparecer apenas uma vez neste plano.");
    seen.add(code);
    if (!title || title.length > 100) throw new Error("Informe o nome de cada modalidade (até 100 caracteres).");
    if (!Number.isFinite(originalPrice) || originalPrice <= 0 || originalPrice > 99999) throw new Error("Confira o preço normal de cada modalidade.");
    if (isOnSale && (!salePrice || !Number.isFinite(salePrice) || salePrice <= 0 || salePrice >= originalPrice)) throw new Error("O preço promocional precisa ser menor que o preço normal.");
    if (!Number.isInteger(credits) || credits < 1 || credits > 100) throw new Error("Informe de 1 a 100 créditos de mentoria por mês.");
    if (code === "annual_installment" && (!Number.isInteger(installmentCount) || installmentCount! < 2 || installmentCount! > 12)) throw new Error("Escolha de 2 a 12 parcelas.");
    return {
      product_id: productId,
      code,
      title,
      original_price: originalPrice,
      is_on_sale: isOnSale,
      sale_price: isOnSale ? salePrice : null,
      price: isOnSale ? (salePrice as number) : originalPrice,
      payment_methods: ["CREDIT_CARD"],
      commitment_months: code === "monthly_recurring" ? 1 : 12,
      monthly_mentorship_credits: credits,
      installment_count: installmentCount,
      requires_contract: code !== "monthly_recurring",
      is_active: item.is_active === true,
    };
  });

  const { data: product, error: productError } = await supabase.from("billing_products")
    .select("id,mentorship_credits,display_location").eq("id", productId).single();
  if (productError || !product || product.mentorship_credits < 1 || !["mentoria", "both"].includes(product.display_location)) {
    throw new Error("As modalidades só podem ser vinculadas a um plano com créditos de mentoria e exibição na área de mentoria.");
  }

  if (options.length) {
    const { error } = await supabase.from("billing_product_payment_options")
      .upsert(options, { onConflict: "product_id,code" });
    if (error) throw new Error(error.message);
  }

  const featuredCode = String(formData.get("featured_payment_option_code") || "").trim();
  if (featuredCode && !options.some(option => option.code === featuredCode && option.is_active)) throw new Error("A modalidade em destaque precisa estar ativa.");
  const { error: featuredError } = await supabase.from("billing_products").update({ featured_payment_option_code: featuredCode || null }).eq("id", productId);
  if (featuredError) throw new Error(featuredError.message);

  const submittedCodes = new Set(options.map((option) => option.code));
  for (const code of validCodes) {
    if (submittedCodes.has(code)) continue;
    const { error: deleteError } = await supabase.from("billing_product_payment_options")
      .delete().eq("product_id", productId).eq("code", code);
    if (deleteError) throw new Error(`Não foi possível excluir a modalidade ${code}: ${deleteError.message}`);
  }

  revalidateTag("public-plan-catalog");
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
  revalidateTag("public-plan-catalog");
  revalidatePath("/admin/planos");
  revalidatePath("/planos/mentoria");
  redirect("/admin/planos?payment_option_saved=1");
}
