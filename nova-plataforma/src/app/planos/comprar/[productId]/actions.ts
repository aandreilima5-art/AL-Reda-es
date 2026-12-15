"use server";

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function submitPixProof(formData: FormData) {
  const productId = String(formData.get("product_id") || "");
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=" + encodeURIComponent("/planos/comprar/" + productId));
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
  const productId = String(formData.get("product_id") || "");
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=" + encodeURIComponent("/planos/comprar/" + productId));
  const requestedMode = String(formData.get("payment_mode") || "detached");
  const couponCode = String(formData.get("coupon_code") || "").trim().toUpperCase();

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

  // RPC valida o cupom, limita usos e cria pedido/assinatura/reserva atomicamente.
  const { data: orderData, error: orderError } = await supabase.rpc("create_asaas_card_checkout_order", {
    target_product_id: product.id,
    target_payment_mode: paymentMode,
    target_coupon_code: couponCode || null
  });
  if (orderError || !orderData) {
    throw new Error(orderError?.message || "Não foi possível preparar o pedido.");
  }

  const order = orderData as {
    payment_id: string;
    subscription_id: string | null;
    amount: number;
    original_amount: number;
    discount_percent: number;
    discount_amount: number;
    coupon_code: string | null;
    scholarship?: boolean;
  };

  if (order.scholarship) {
    revalidatePath("/student");
    revalidatePath("/admin/creditos");
    redirect("/planos?scholarship=1");
  }

  const admin = createSupabaseAdminClient();
  const apiKey = process.env.ASAAS_API_KEY;
  if (!apiKey) {
    await admin.from("billing_payments").update({ status: "failed" }).eq("id", order.payment_id);
    if (order.subscription_id) await admin.from("billing_subscriptions").update({ status: "cancelled" }).eq("id", order.subscription_id);
    throw new Error("A integração com cartão ainda não está configurada. Entre em contato com a equipe.");
  }
  const configuredSiteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://www.redacaosa.com.br";
  const siteUrl = configuredSiteUrl.endsWith("/") ? configuredSiteUrl.slice(0, -1) : configuredSiteUrl;
  const chargeTypes = paymentMode === "recurring" ? ["RECURRENT"] : paymentMode === "installment" ? ["INSTALLMENT"] : ["DETACHED"];
  const body: Record<string, unknown> = {
    billingTypes: ["CREDIT_CARD"],
    chargeTypes,
    minutesToExpire: 60,
    externalReference: order.payment_id,
    callback: {
      successUrl: siteUrl + "/planos?checkout=success",
      cancelUrl: siteUrl + "/planos?checkout=cancelled",
      expiredUrl: siteUrl + "/planos?checkout=expired"
    },
    items: [{
      name: product.title + (order.discount_percent > 0 ? " (cupom " + order.coupon_code + ")" : ""),
      description: (product.description || product.title).trim().slice(0, 150),
      quantity: 1,
      value: Number(order.amount)
    }]
  };

  if (paymentMode === "installment") {
    body.installment = { maxInstallmentCount: 10 };
  } else if (paymentMode === "recurring") {
    body.subscription = {
      cycle: asaasCycle(product.interval_unit as string, Number(product.interval_count || 1)),
      externalReference: order.payment_id,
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
    await admin.from("billing_payments").update({ status: "failed" }).eq("id", order.payment_id);
    if (order.subscription_id) await admin.from("billing_subscriptions").update({ status: "cancelled" }).eq("id", order.subscription_id);
    throw new Error(error instanceof Error ? error.message : "Não foi possível criar o checkout no Asaas.");
  }

  const { error: updateError } = await admin.from("billing_payments").update({
    asaas_checkout_id: checkout.id,
    asaas_checkout_url: checkout.link
  }).eq("id", order.payment_id);
  if (updateError) {
    await admin.from("billing_payments").update({ status: "failed" }).eq("id", order.payment_id);
    if (order.subscription_id) await admin.from("billing_subscriptions").update({ status: "cancelled" }).eq("id", order.subscription_id);
    throw new Error("Checkout criado, mas não foi possível salvar o vínculo do pedido. A tentativa foi cancelada; tente novamente.");
  }

  redirect(checkout.link as string);
}
