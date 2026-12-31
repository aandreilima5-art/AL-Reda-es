"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

async function requireAdmin() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (profile?.role !== "admin") throw new Error("Apenas administradores podem gerenciar planos.");
  return supabase;
}

function readProduct(formData: FormData) {
  const title = String(formData.get("title") || "").trim();
  const description = String(formData.get("description") || "").trim();
  const productType = String(formData.get("product_type") || "");
  const regularPrice = Number(String(formData.get("regular_price") || "").replace(",", "."));
  const isOnSale = formData.get("is_on_sale") === "on";
  const promotionPriceRaw = String(formData.get("promotion_price") || "").trim();
  const promotionPrice = promotionPriceRaw ? Number(promotionPriceRaw.replace(",", ".")) : null;
  const essayCreditsInput = Number(formData.get("essay_credits"));
  const monitoringCreditsInput = Number(formData.get("monitoring_credits"));
  const mentorshipCreditsInput = Number(formData.get("mentorship_credits"));
  const accompanimentCreditsInput = Number(formData.get("accompaniment_credits"));
  const privateLessonCredits = Number(formData.get("private_lesson_credits"));
  const individualMonitoringCredits=Number(formData.get("individual_monitoring_credits")||0);
  const interactiveMonitoringCredits = Number(formData.get("interactive_monitoring_credits"));
  // Pacotes avulsos e planos de curso podem combinar as seis carteiras independentes.
  const essayCredits = essayCreditsInput;
  const monitoringCredits = monitoringCreditsInput;
  const mentorshipCredits = mentorshipCreditsInput;
  const accompanimentCredits = accompanimentCreditsInput;
  const intervalUnit = String(formData.get("interval_unit") || "");
  const intervalCount = Number(formData.get("interval_count") || 1);
  const isActive = formData.get("is_active") === "on";
  const displayLocation = String(formData.get("display_location") || "both");
  const courseId = String(formData.get("course_id") || "").trim() || null;
  if (!title || title.length > 100) throw new Error("Informe um nome com até 100 caracteres.");
  if (!["redacao", "mentoria", "both"].includes(displayLocation)) throw new Error("Escolha onde o plano será exibido.");
  if (!["essay_subscription", "essay_credit_pack", "course_subscription"].includes(productType)) throw new Error("Tipo de plano inválido.");
  if (productType === "course_subscription" && !courseId) throw new Error("Selecione o curso ao qual este produto dará acesso.");
  if (!Number.isFinite(regularPrice) || regularPrice <= 0 || regularPrice > 99999) throw new Error("Informe um preço normal válido.");
  if (isOnSale && (!promotionPrice || !Number.isFinite(promotionPrice) || promotionPrice <= 0 || promotionPrice >= regularPrice)) throw new Error("O preço promocional deve ser maior que zero e menor que o preço normal.");
  if (!isOnSale && promotionPriceRaw && (!Number.isFinite(promotionPrice as number) || (promotionPrice as number) <= 0 || (promotionPrice as number) >= regularPrice)) throw new Error("Se informar um preço promocional, ele deve ser menor que o preço normal.");
  if (![essayCredits, monitoringCredits, mentorshipCredits, accompanimentCredits, privateLessonCredits, interactiveMonitoringCredits, individualMonitoringCredits].every(value => Number.isInteger(value) && value >= 0 && value <= 10000)) throw new Error("Informe quantidades inteiras entre 0 e 10.000 para cada carteira.");
  if (productType === "essay_subscription" && essayCredits < 1) throw new Error("Assinaturas precisam incluir créditos de correção.");
  if (productType === "essay_subscription" && (monitoringCredits !== 0 || mentorshipCredits !== 0 || accompanimentCredits !== 0 || privateLessonCredits !== 0 || interactiveMonitoringCredits !== 0 || individualMonitoringCredits !== 0)) throw new Error("Assinaturas recorrentes podem incluir apenas créditos de correção. Use um pacote avulso ou um plano de curso para combinar carteiras.");
  if (productType === "essay_credit_pack" && essayCredits + monitoringCredits + mentorshipCredits + accompanimentCredits + privateLessonCredits + interactiveMonitoringCredits + individualMonitoringCredits < 1) throw new Error("O pacote precisa incluir ao menos um crédito.");
  if (productType !== "essay_credit_pack" && !["week", "month", "year"].includes(intervalUnit)) throw new Error("Selecione a periodicidade.");
  if (productType !== "essay_credit_pack" && (!Number.isInteger(intervalCount) || intervalCount < 1 || intervalCount > 24)) throw new Error("Periodicidade inválida.");
  return {
    product_type: productType,
    title,
    description: description || null,
    price: isOnSale ? promotionPrice : regularPrice,
    original_price: regularPrice,
    is_on_sale: isOnSale,
    currency: "BRL",
    essay_credits: essayCredits,
    monitoring_credits: monitoringCredits,
    mentorship_credits: mentorshipCredits,
    accompaniment_credits: accompanimentCredits,
    private_lesson_credits: privateLessonCredits,
    interactive_monitoring_credits: interactiveMonitoringCredits,
    individual_monitoring_credits:individualMonitoringCredits,
    course_id: productType === "course_subscription" ? courseId : null,
    interval_unit: productType === "essay_credit_pack" ? null : intervalUnit,
    interval_count: productType === "essay_credit_pack" ? 1 : intervalCount,
    is_active: isActive,
    display_location: displayLocation
  };
}

export async function setFeaturedPublicPlan(formData: FormData) {
  const supabase = await requireAdmin();
  const selection = String(formData.get("featured_selection") || "").trim();
  if (!selection) throw new Error("Selecione o plano que ficará em destaque.");
  const [productId, optionCode = ""] = selection.split("::");
  const { data: product, error: productError } = await supabase.from("billing_products")
    .select("id,is_active,mentorship_credits").eq("id", productId).single();
  if (productError || !product || !product.is_active) throw new Error("Escolha um plano ativo.");
  if (optionCode) {
    const { data: option, error: optionError } = await supabase.from("billing_product_payment_options")
      .select("id").eq("product_id", productId).eq("code", optionCode).eq("is_active", true).maybeSingle();
    if (optionError || !option) throw new Error("A modalidade selecionada não está disponível para compra.");
  }
  const { error: clearError } = await supabase.from("billing_products")
    .update({ is_featured_public: false, featured_payment_option_code: null }).eq("is_featured_public", true);
  if (clearError) throw new Error(clearError.message);
  const { error: saveError } = await supabase.from("billing_products")
    .update({ is_featured_public: true, featured_payment_option_code: optionCode || null }).eq("id", productId);
  if (saveError) throw new Error(saveError.message);
  revalidateTag("public-plan-catalog");
  revalidatePath("/admin/planos");
  revalidatePath("/");
  revalidatePath("/planos");
  redirect("/admin/planos?featured_saved=1");
}

export async function createBillingProduct(formData: FormData) {
  const supabase = await requireAdmin();
  const payload = readProduct(formData);
  const { error } = await supabase.from("billing_products").insert(payload);
  if (error) throw new Error(error.message);
  revalidateTag("public-plan-catalog");
  revalidatePath("/admin/planos");
  revalidatePath("/planos");
  redirect("/admin/planos?saved=1");
}

export async function deleteBillingProduct(formData: FormData) {
  const supabase = await requireAdmin();
  const id = String(formData.get("id") || "").trim();
  if (!id) throw new Error("Plano não identificado.");

  const { data, error } = await supabase
    .from("billing_products")
    .delete()
    .eq("id", id)
    .eq("is_active", false)
    .select("id")
    .maybeSingle();

  if (error) {
    if (error.code === "23503") redirect("/admin/planos?delete_error=linked");
    redirect("/admin/planos?delete_error=failed");
  }
  if (!data) redirect("/admin/planos?delete_error=not_found");

  revalidateTag("public-plan-catalog");
  revalidatePath("/admin/planos");
  revalidatePath("/planos");
  redirect("/admin/planos?deleted=1");
}


export async function archiveBillingProduct(formData: FormData) {
  const supabase = await requireAdmin();
  const id = String(formData.get("id") || "").trim();
  if (!id) redirect("/admin/planos?archive_error=not_found");
  const { data, error } = await supabase
    .from("billing_products")
    .update({ is_active: false })
    .eq("id", id)
    .eq("is_active", true)
    .select("id")
    .maybeSingle();
  if (error || !data) redirect("/admin/planos?archive_error=failed");
  revalidateTag("public-plan-catalog");
  revalidatePath("/admin/planos");
  revalidatePath("/admin/planos/arquivados");
  revalidatePath("/planos");
  redirect("/admin/planos?archived=1");
}

export async function reactivateBillingProduct(formData: FormData) {
  const supabase = await requireAdmin();
  const id = String(formData.get("id") || "").trim();
  if (!id) redirect("/admin/planos/arquivados?delete_error=not_found");
  const { data, error } = await supabase.from("billing_products").update({ is_active: true }).eq("id", id).eq("is_active", false).select("id").maybeSingle();
  if (error || !data) redirect("/admin/planos/arquivados?delete_error=failed");
  revalidateTag("public-plan-catalog");
  revalidatePath("/admin/planos");
  revalidatePath("/admin/planos/arquivados");
  revalidatePath("/planos");
  redirect("/admin/planos/arquivados?restored=1");
}

export async function updateBillingProduct(formData: FormData) {
  const supabase = await requireAdmin();
  const id = String(formData.get("id") || "").trim();
  if (!id) throw new Error("Plano não identificado.");
  const payload = readProduct(formData);
  const { error } = await supabase.from("billing_products").update(payload).eq("id", id);
  if (error) throw new Error(error.message);
  revalidateTag("public-plan-catalog");
  revalidatePath("/admin/planos");
  revalidatePath("/planos");
  redirect("/admin/planos?saved=1");
}
