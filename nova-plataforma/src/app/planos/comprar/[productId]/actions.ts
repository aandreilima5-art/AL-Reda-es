"use server";

import { randomUUID, createHash } from "crypto";
import { headers } from "next/headers";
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
  const admin = createSupabaseAdminClient();
  const requestedMode = String(formData.get("payment_mode") || "detached");
  const couponCode = String(formData.get("coupon_code") || "").trim().toUpperCase();
  const paymentOptionId = String(formData.get("payment_option_id") || "").trim();

  const { data: product, error: productError } = await supabase.from("billing_products")
    .select("id,title,description,price,product_type,interval_unit,interval_count")
    .eq("id", productId).eq("is_active", true).single();
  if (productError || !product) throw new Error("Plano não encontrado ou indisponível.");

  let paymentMode: "detached" | "installment" | "recurring";
  let orderData: any;
  let optionTitle: string | null = null;
  let optionCode: string | null = null;
  if (paymentOptionId) {
    const { data: option, error: optionError } = await supabase.from("billing_product_payment_options")
      .select("id,product_id,code,title,price,original_price,is_on_sale,sale_price,requires_contract,commitment_months,monthly_mentorship_credits,installment_count,is_active")
      .eq("id", paymentOptionId).eq("product_id", product.id).eq("is_active", true).single();
    if (optionError || !option) throw new Error("A modalidade escolhida não está mais disponível.");

    const requestHeaders = await headers();
    const forwardedFor = requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim();
    const candidateIp = forwardedFor || requestHeaders.get("x-real-ip");
    const ip = candidateIp && /^[0-9a-fA-F:.]+$/.test(candidateIp) ? candidateIp : null;
    const userAgent = requestHeaders.get("user-agent")?.slice(0, 500) || null;
    const { data: profile } = await supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle();
    let agreementId: string | null = null;
    let termsAcceptanceId: string | null = null;

    if (option.requires_contract) {
      const signerName = String(formData.get("signer_full_name") || profile?.full_name || "").trim();
      const signerDocument = String(formData.get("signer_document") || "").trim();
      const accepted = formData.get("accept_contract") === "on";
      if (!accepted || signerName.length < 5) throw new Error("Leia e aceite o contrato anual, informando seu nome completo.");
      const configuredPrice = Number(option.is_on_sale ? option.sale_price : option.price);
      const priceText = configuredPrice.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
      const priceClause = option.code === "annual_recurring"
        ? "Preço mensal: " + priceText + ". Compromisso total de 12 cobranças mensais, sujeito aos descontos de cupom efetivamente validados no checkout."
        : "Preço total da contratação anual: " + priceText + (option.code === "annual_installment" ? " em até " + option.installment_count + " parcelas no cartão." : " em pagamento à vista.") + (couponCode ? " Cupom sujeito à validação no checkout." : "");
      const contractText = [
        "CONTRATO DE PRESTAÇÃO DE SERVIÇOS DE MENTORIA — REDAÇÕES S.A.",
        "Versão 1.0",
        "Contratante: " + signerName,
        "Plano: " + product.title,
        "Modalidade: " + option.title,
        "Prazo de compromisso: 12 meses.",
        priceClause,
        "Créditos: " + option.monthly_mentorship_credits + " crédito(s) de mentoria liberados por mês após a confirmação da cobrança ou conforme calendário da modalidade anual.",
        "Cobrança: " + (option.code === "annual_recurring" ? "recorrente mensal durante o compromisso de 12 meses, com encerramento programado após a décima segunda cobrança." : option.code === "annual_installment" ? "compra anual parcelada, sem renovação automática." : "compra anual à vista, sem renovação automática."),
        "O cancelamento antecipado, a inadimplência, a suspensão de serviços e eventuais reembolsos observarão as condições comerciais apresentadas no checkout e a legislação aplicável. O contratante declara que leu e concorda com este instrumento eletrônico.",
        "A assinatura eletrônica é registrada com identificação da conta, data e hora, endereço IP quando disponível, agente do navegador e resumo criptográfico SHA-256 deste documento."
      ].join("\n");
      const agreementHash = createHash("sha256").update(contractText).digest("hex");
      const { data: agreement, error: agreementError } = await admin.from("mentorship_agreements").insert({
        student_id: user.id, product_id: product.id, payment_option_id: option.id,
        agreement_version: "1.0", agreement_text: contractText, agreement_sha256: agreementHash,
        signer_full_name: signerName, signer_document: signerDocument || null,
        signature_ip: ip, user_agent: userAgent, status: "signed"
      }).select("id").single();
      if (agreementError || !agreement) throw new Error(agreementError?.message || "Não foi possível registrar a assinatura do contrato.");
      agreementId = agreement.id;
    } else {
      if (formData.get("accept_terms") !== "on") throw new Error("Aceite os termos da modalidade mensal para continuar.");
      const termsText = "TERMOS DA MENTORIA MENSAL — REDAÇÕES S.A. Versão 1.0. Cobrança recorrente mensal sem fidelidade. A renovação ocorre a cada mês até o cancelamento. O cancelamento interrompe as próximas cobranças, sem compromisso mínimo de permanência. Os créditos do ciclo são liberados após a confirmação da respectiva cobrança. O aluno pode solicitar cancelamento pelos canais de atendimento da plataforma.";
      const termsHash = createHash("sha256").update(termsText).digest("hex");
      const { data: acceptance, error: termsError } = await admin.from("mentorship_terms_acceptances").insert({
        student_id: user.id, product_id: product.id, payment_option_id: option.id,
        terms_version: "1.0", terms_text: termsText, terms_sha256: termsHash,
        accepted_ip: ip, user_agent: userAgent
      }).select("id").single();
      if (termsError || !acceptance) throw new Error(termsError?.message || "Não foi possível registrar o aceite dos termos.");
      termsAcceptanceId = acceptance.id;
    }

    const { data, error } = await supabase.rpc("create_asaas_mentorship_checkout_order", {
      target_payment_option_id: option.id,
      target_coupon_code: couponCode || null,
      target_agreement_id: agreementId,
      target_terms_acceptance_id: termsAcceptanceId
    });
    if (error || !data) throw new Error(error?.message || "Não foi possível preparar o pedido de mentoria.");
    orderData = data;
    paymentMode = data.payment_mode as "detached" | "installment" | "recurring";
    optionTitle = option.title;
    optionCode = option.code;
  } else {
    const isRecurringProduct = Boolean(product.interval_unit);
    paymentMode = !isRecurringProduct ? "detached" : product.interval_unit === "year" && requestedMode === "installment" ? "installment" : "recurring";
    const { data, error } = await supabase.rpc("create_asaas_card_checkout_order", {
      target_product_id: product.id,
      target_payment_mode: paymentMode,
      target_coupon_code: couponCode || null
    });
    if (error || !data) throw new Error(error?.message || "Não foi possível preparar o pedido.");
    orderData = data;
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
    payment_mode?: "detached" | "installment" | "recurring";
    installment_count?: number | null;
    option_code?: string;
  };

  if (order.scholarship) {
    revalidatePath("/student");
    revalidatePath("/admin/creditos");
    redirect("/planos?scholarship=1");
  }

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
      name: product.title + (optionTitle ? " — " + optionTitle : "") + (order.discount_percent > 0 ? " (cupom " + order.coupon_code + ")" : ""),
      description: (product.description || product.title).trim().slice(0, 150),
      quantity: 1,
      value: Number(order.amount)
    }]
  };

  if (paymentMode === "installment") {
    body.installment = { maxInstallmentCount: Math.max(2, Math.min(12, Number(order.installment_count || 10))) };
  } else if (paymentMode === "recurring") {
    const firstDueDate = new Date(Date.now() + 86400000);
    const subscriptionConfig: Record<string, unknown> = {
      cycle: optionCode ? "MONTHLY" : asaasCycle(product.interval_unit as string, Number(product.interval_count || 1)),
      externalReference: order.payment_id,
      nextDueDate: firstDueDate.toISOString().slice(0, 10)
    };
    if (optionCode === "annual_recurring") {
      const finalDueDate = new Date(firstDueDate);
      finalDueDate.setMonth(finalDueDate.getMonth() + 11);
      subscriptionConfig.endDate = finalDueDate.toISOString().slice(0, 10);
    }
    body.subscription = subscriptionConfig;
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
