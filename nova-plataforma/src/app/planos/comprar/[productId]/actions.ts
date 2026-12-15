"use server";

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function submitPixProof(formData: FormData) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const productId = String(formData.get("product_id") || "");
  const couponCode = String(formData.get("coupon_code") || "").trim().toUpperCase();
  const file = formData.get("receipt");
  let receiptPath: string | null = null;

  if (file instanceof File && file.size > 0) {
    if (file.size > 5 * 1024 * 1024) throw new Error("Envie um comprovante de até 5 MB.");
    const allowed = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
    if (!allowed.includes(file.type)) throw new Error("Formato inválido. Envie JPG, PNG, WEBP ou PDF.");
    const extension = file.type === "application/pdf" ? "pdf" : file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
    receiptPath = user.id + "/" + randomUUID() + "." + extension;
    const { error: uploadError } = await supabase.storage.from("pix-proofs").upload(receiptPath, file, {
      contentType: file.type, upsert: false
    });
    if (uploadError) throw new Error("Não foi possível enviar o comprovante: " + uploadError.message);
  }

  const { data: resultId, error } = await supabase.rpc("submit_manual_pix_payment", {
    target_product_id: productId,
    target_receipt_path: receiptPath,
    target_coupon_code: couponCode || null
  });
  if (error) {
    if (receiptPath) await supabase.storage.from("pix-proofs").remove([receiptPath]);
    throw new Error(error.message);
  }

  const { data: payment } = await supabase.from("billing_payments").select("id").eq("id", resultId).maybeSingle();
  revalidatePath("/admin/pagamentos");
  revalidatePath("/admin/creditos");
  revalidatePath("/student");
  if (!payment) {
    if (receiptPath) await supabase.storage.from("pix-proofs").remove([receiptPath]);
    redirect("/planos?scholarship=1");
  }
  redirect("/planos?submitted=1");
}


function asaasCycle(unit: string, count: number): string {
  const cycles: Record<string, string> = {
    "week:1": "WEEKLY",
    "week:2": "BIWEEKLY",
    "month:1": "MONTHLY",
    "month:2": "BIMONTHLY",
    "month:3": "QUARTERLY",
    "month:6": "SEMIANNUALLY",
    "year:1": "YEARLY"
  };
  const cycle = cycles[unit + ":" + count];
  if (!cycle) throw new Error("Periodicidade não compatível com a recorrência automática do Asaas. Entre em contato com a equipe.");
  return cycle;
}

export async function startAsaasCardCheckout(formData: FormData) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const productId = String(formData.get("product_id") || "");
  const requestedMode = String(formData.get("payment_mode") || "detached");
  const couponCode = String(formData.get("coupon_code") || "").trim();

  if (couponCode) {
    throw new Error("No momento, cupons estão disponíveis somente para pagamentos por PIX. Remova o cupom ou escolha PIX.");
  }

  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (profile?.role !== "student") throw new Error("Apenas contas de aluno podem realizar compras.");

  const { data: product, error: productError } = await supabase.from("billing_products")
    .select("id,title,description,price,product_type,interval_unit,interval_count")
    .eq("id", productId).eq("is_active", true).single();
  if (productError || !product) throw new Error("Plano não encontrado ou indisponível.");

  const isRecurringProduct = Boolean(product.interval_unit);
  let paymentMode: "detached" | "installment" | "recurring";
  if (!isRecurringProduct) {
    paymentMode = "detached";
  } else if (product.interval_unit === "year" && requestedMode === "installment") {
    paymentMode = "installment";
  } else {
    paymentMode = "recurring";
  }

  const apiKey = process.env.ASAAS_API_KEY;
  if (!apiKey) throw new Error("A integração com cartão ainda não está configurada. Entre em contato com a equipe.");

  const admin = createSupabaseAdminClient();
  let subscriptionId: string | null = null;
  if (paymentMode === "recurring") {
    const { data: subscription, error: subscriptionError } = await admin.from("billing_subscriptions").insert({
      student_id: user.id,
      product_id: product.id,
      provider: "asaas",
      status: "pending",
      payment_mode: "recurring"
    }).select("id").single();
    if (subscriptionError || !subscription) throw new Error("Não foi possível preparar a assinatura: " + (subscriptionError?.message || "erro desconhecido"));
    subscriptionId = subscription.id;
  }

  const { data: payment, error: paymentError } = await admin.from("billing_payments").insert({
    student_id: user.id,
    product_id: product.id,
    subscription_id: subscriptionId,
    provider: "asaas",
    status: "pending",
    amount: Number(product.price),
    currency: "BRL",
    product_title_snapshot: product.title,
    product_type_snapshot: product.product_type,
    essay_credits_snapshot: 0,
    payment_mode: paymentMode
  }).select("id,amount,product_title_snapshot").single();

  if (paymentError || !payment) {
    if (subscriptionId) await admin.from("billing_subscriptions").update({ status: "cancelled" }).eq("id", subscriptionId);
    throw new Error("Não foi possível registrar o pedido: " + (paymentError?.message || "erro desconhecido"));
  }

  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "https://al-reda-es.vercel.app").replace(/\/$/, "");
  const chargeTypes = paymentMode === "recurring" ? ["RECURRENT"] : paymentMode === "installment" ? ["INSTALLMENT"] : ["DETACHED"];
  const body: Record<string, unknown> = {
    billingTypes: ["CREDIT_CARD"],
    chargeTypes,
    minutesToExpire: 60,
    externalReference: payment.id,
    callback: {
      successUrl: siteUrl + "/planos?checkout=success",
      cancelUrl: siteUrl + "/planos?checkout=cancelled",
      expiredUrl: siteUrl + "/planos?checkout=expired"
    },
    items: [{
      name: product.title,
      description: product.description || product.title,
      quantity: 1,
      value: Number(payment.amount)
    }]
  };

  if (paymentMode === "installment") {
    body.installment = { maxInstallmentCount: 10 };
  } else if (paymentMode === "recurring") {
    body.subscription = {
      cycle: asaasCycle(product.interval_unit as string, Number(product.interval_count || 1)),
      externalReference: payment.id,
      nextDueDate: new Date(Date.now() + 86400000).toISOString().slice(0, 10)
    };
  }

  const apiBase = process.env.ASAAS_ENVIRONMENT === "sandbox"
    ? "https://api-sandbox.asaas.com/v3"
    : "https://api.asaas.com/v3";

  let checkout: { id?: string; link?: string };
  try {
    const response = await fetch(apiBase + "/checkouts", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "accept": "application/json",
        "access_token": apiKey,
        "User-Agent": "RedacoesSA/1.0"
      },
      body: JSON.stringify(body),
      cache: "no-store"
    });
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result?.errors?.[0]?.description || result?.message || "O Asaas recusou a criação do checkout.");
    }
    checkout = result;
    if (!checkout.id || !checkout.link) throw new Error("O Asaas não retornou o link do checkout.");
  } catch (error) {
    await admin.from("billing_payments").update({ status: "failed" }).eq("id", payment.id);
    if (subscriptionId) await admin.from("billing_subscriptions").update({ status: "cancelled" }).eq("id", subscriptionId);
    throw new Error(error instanceof Error ? error.message : "Não foi possível criar o checkout no Asaas.");
  }

  const { error: updateError } = await admin.from("billing_payments").update({
    asaas_checkout_id: checkout.id,
    asaas_checkout_url: checkout.link
  }).eq("id", payment.id);
  if (updateError) throw new Error("Checkout criado, mas não foi possível salvar o vínculo do pedido. Contate o suporte antes de tentar novamente.");

  redirect(checkout.link as string);
}
