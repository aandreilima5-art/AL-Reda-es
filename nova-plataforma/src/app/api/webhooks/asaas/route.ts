import { NextRequest, NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { sendUserNotification } from "@/lib/notifications/send-user-notification";

type AsaasWebhook = {
  id?: string;
  event?: string;
  checkout?: { id?: string; status?: string; externalReference?: string };
  subscription?: { id?: string; externalReference?: string; status?: string };
  payment?: {
    id?: string;
    subscription?: string;
    externalReference?: string;
    checkoutSession?: string;
    value?: number;
    status?: string;
    confirmedDate?: string;
    paymentDate?: string;
  };
};

export async function POST(request: NextRequest) {
  const expectedToken = process.env.ASAAS_WEBHOOK_TOKEN;
  const receivedToken = request.headers.get("asaas-access-token");
  if (!expectedToken || !receivedToken || receivedToken !== expectedToken) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let payload: AsaasWebhook;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (!payload.id || !payload.event) {
    return NextResponse.json({ error: "Invalid webhook payload" }, { status: 400 });
  }

  const supabase = createSupabaseAdminClient();
  const { error: eventError } = await supabase.from("billing_payment_events").upsert({
    provider: "asaas",
    provider_event_id: payload.id,
    event_type: payload.event,
    payload: payload as unknown as Record<string, unknown>
  }, { onConflict: "provider,provider_event_id", ignoreDuplicates: true });
  if (eventError) {
    console.error("[Asaas webhook] Could not persist event:", eventError);
    return NextResponse.json({ error: "Could not persist event" }, { status: 500 });
  }

  const { data: eventRow, error: eventLookupError } = await supabase
    .from("billing_payment_events").select("id,processed_at,payment_id,event_type")
    .eq("provider", "asaas").eq("provider_event_id", payload.id).single();
  if (eventLookupError || !eventRow) return NextResponse.json({ error: "Could not read event" }, { status: 500 });
  const retryablePaymentEvent = ["PAYMENT_CONFIRMED", "PAYMENT_RECEIVED"].includes(eventRow.event_type) && !eventRow.payment_id;
  if (eventRow.processed_at && !retryablePaymentEvent) return NextResponse.json({ received: true, duplicate: true });

  const markProcessed = async (paymentId?: string, processingError?: string) => {
    await supabase.from("billing_payment_events").update({
      payment_id: paymentId || null,
      processed_at: new Date().toISOString(),
      processing_error: processingError || null
    }).eq("id", eventRow.id);
  };

  try {
    if (payload.event.startsWith("CHECKOUT_")) {
      const checkoutId = payload.checkout?.id;
      if (!checkoutId) {
        await markProcessed(undefined, "Evento de checkout sem checkout.id.");
        return NextResponse.json({ received: true });
      }
      const { data: payment, error } = await supabase.from("billing_payments")
        .select("id,status,student_id,product_title_snapshot").eq("provider", "asaas")
        .eq("asaas_checkout_id", checkoutId).maybeSingle();
      if (error) throw error;
      if (!payment) {
        await markProcessed(undefined, "Pagamento local não encontrado para o checkout.");
        return NextResponse.json({ received: true });
      }

      if (payload.event === "CHECKOUT_PAID" && payment.status === "pending") {
        const { error: confirmError } = await supabase.rpc("confirm_billing_payment", {
          target_payment_id: payment.id,
          confirmed_provider_payment_id: "checkout:" + checkoutId,
          confirmation_time: new Date().toISOString()
        });
        if (confirmError) throw confirmError;
        await sendUserNotification({ userId: payment.student_id, type: "purchase_confirmed", title: "Compra confirmada!", body: `O pagamento de ${payment.product_title_snapshot || "seu pedido"} foi confirmado e o acesso/créditos foram liberados.`, href: "/student" });
      } else if ((payload.event === "CHECKOUT_CANCELED" || payload.event === "CHECKOUT_EXPIRED") && payment.status === "pending") {
        const { error: cancelError } = await supabase.from("billing_payments")
          .update({ status: "cancelled" }).eq("id", payment.id).eq("status", "pending");
        if (cancelError) throw cancelError;
      }
      await markProcessed(payment.id);
      return NextResponse.json({ received: true });
    }

    if (payload.event === "SUBSCRIPTION_DELETED" && payload.subscription?.id) {
      const { data: subscription, error } = await supabase.from("billing_subscriptions")
        .select("id").eq("provider", "asaas")
        .eq("provider_subscription_id", payload.subscription.id).maybeSingle();
      if (error) throw error;
      if (subscription) {
        const { error: updateError } = await supabase.from("billing_subscriptions")
          .update({ status: "cancelled", cancelled_at: new Date().toISOString(), cancel_at_period_end: false })
          .eq("id", subscription.id);
        if (updateError) throw updateError;
      }
      await markProcessed();
      return NextResponse.json({ received: true });
    }

    if (payload.event === "SUBSCRIPTION_CREATED" && payload.subscription?.id) {
      const localPaymentId = payload.subscription.externalReference;
      if (!localPaymentId) {
        await markProcessed(undefined, "Assinatura sem externalReference para vincular ao pedido.");
        return NextResponse.json({ received: true });
      }
      const { data: payment, error: paymentError } = await supabase.from("billing_payments")
        .select("id,subscription_id").eq("id", localPaymentId).maybeSingle();
      if (paymentError) throw paymentError;
      if (!payment?.subscription_id) {
        throw new Error("Assinatura local ainda não encontrada para vincular o evento SUBSCRIPTION_CREATED.");
      }
      const { error } = await supabase.from("billing_subscriptions").update({
        provider_subscription_id: payload.subscription.id,
        status: "active"
      }).eq("id", payment.subscription_id);
      if (error) throw error;
      await markProcessed(payment.id);
      return NextResponse.json({ received: true });
    }

    if ((payload.event === "PAYMENT_CONFIRMED" || payload.event === "PAYMENT_RECEIVED") && payload.payment?.id && !payload.payment.subscription) {
      const asaasPaymentId = payload.payment.id;
      const externalReference = payload.payment.externalReference;
      const checkoutSession = payload.payment.checkoutSession;
      let localPayment: { id: string; status: string; student_id: string; product_title_snapshot: string | null } | null = null;

      if (externalReference) {
        const { data, error } = await supabase.from("billing_payments")
          .select("id,status,student_id,product_title_snapshot").eq("id", externalReference).eq("provider", "asaas").maybeSingle();
        if (error) throw error;
        localPayment = data;
      }

      if (!localPayment && checkoutSession) {
        const { data, error } = await supabase.from("billing_payments")
          .select("id,status,student_id,product_title_snapshot").eq("asaas_checkout_id", checkoutSession).eq("provider", "asaas").maybeSingle();
        if (error) throw error;
        localPayment = data;
      }

      if (!localPayment) {
        throw new Error(
          "Pedido local não encontrado. externalReference=" + (externalReference || "vazio") +
          "; checkoutSession=" + (checkoutSession || "vazio")
        );
      }
      if (localPayment.status === "pending") {
        const { error: confirmError } = await supabase.rpc("confirm_billing_payment", {
          target_payment_id: localPayment.id,
          confirmed_provider_payment_id: asaasPaymentId,
          confirmation_time: payload.payment.confirmedDate || payload.payment.paymentDate || new Date().toISOString()
        });
        if (confirmError) throw confirmError;
        await sendUserNotification({ userId: localPayment.student_id, type: "purchase_confirmed", title: "Compra confirmada!", body: `O pagamento de ${localPayment.product_title_snapshot || "seu pedido"} foi confirmado e o acesso/créditos foram liberados.`, href: "/student" });
      } else if (localPayment.status === "paid") {
        const { error: linkError } = await supabase.from("billing_payments")
          .update({ provider_payment_id: asaasPaymentId }).eq("id", localPayment.id);
        if (linkError) throw linkError;
      } else {
        throw new Error("O pedido localizado não está pendente nem pago; status atual: " + localPayment.status);
      }
      await markProcessed(localPayment.id);
      return NextResponse.json({ received: true });
    }

    if ((payload.event === "PAYMENT_CONFIRMED" || payload.event === "PAYMENT_RECEIVED") && payload.payment?.id && payload.payment.subscription) {
      const asaasPaymentId = payload.payment.id;
      const { data: alreadyRegistered, error: existingError } = await supabase.from("billing_payments")
        .select("id,status,provider_payment_id")
        .eq("provider", "asaas").eq("provider_payment_id", asaasPaymentId).maybeSingle();
      if (existingError) throw existingError;
      if (alreadyRegistered) {
        await markProcessed(alreadyRegistered.id);
        return NextResponse.json({ received: true, duplicate: true });
      }

      const { data: localSubscription, error: subscriptionError } = await supabase.from("billing_subscriptions")
        .select("id,student_id,product_id,coupon_id,coupon_code_snapshot,discount_percent_snapshot,discount_amount_snapshot,payment_option_id,payment_option_title_snapshot,payment_option_code_snapshot,mentorship_monthly_credits_snapshot,commitment_months_snapshot").eq("provider", "asaas")
        .eq("provider_subscription_id", payload.payment.subscription).maybeSingle();
      if (subscriptionError) throw subscriptionError;
      if (!localSubscription) {
        throw new Error("Assinatura Asaas ainda não vinculada à assinatura local. O evento será tentado novamente.");
      }

      const { data: initialPayment, error: initialError } = await supabase.from("billing_payments")
        .select("id,status,provider_payment_id").eq("subscription_id", localSubscription.id)
        .eq("provider", "asaas").order("created_at", { ascending: true }).limit(1).maybeSingle();
      if (initialError) throw initialError;

      if (initialPayment && initialPayment.status === "paid" && initialPayment.provider_payment_id?.startsWith("checkout:")) {
        const { error } = await supabase.from("billing_payments")
          .update({ provider_payment_id: asaasPaymentId }).eq("id", initialPayment.id);
        if (error) throw error;
        await markProcessed(initialPayment.id);
        return NextResponse.json({ received: true });
      }

      const { data: newPayment, error: createError } = await supabase.from("billing_payments").insert({
        student_id: localSubscription.student_id,
        product_id: localSubscription.product_id,
        subscription_id: localSubscription.id,
        provider: "asaas",
        status: "pending",
        amount: Number(payload.payment.value || 0),
        currency: "BRL",
        product_title_snapshot: "Assinatura Asaas",
        product_type_snapshot: "essay_subscription",
        essay_credits_snapshot: 0,
        mentorship_credits_snapshot: localSubscription.mentorship_monthly_credits_snapshot || 0,
        mentorship_monthly_credits_snapshot: localSubscription.mentorship_monthly_credits_snapshot || 0,
        payment_option_id: localSubscription.payment_option_id,
        payment_option_title_snapshot: localSubscription.payment_option_title_snapshot,
        payment_option_code_snapshot: localSubscription.payment_option_code_snapshot,
        payment_mode: "recurring",
        coupon_id: localSubscription.coupon_id,
        coupon_code_snapshot: localSubscription.coupon_code_snapshot,
        discount_percent_snapshot: localSubscription.discount_percent_snapshot || 0,
        discount_amount_snapshot: localSubscription.discount_amount_snapshot || 0
      }).select("id").single();
      if (createError || !newPayment) throw createError || new Error("Não foi possível registrar a cobrança recorrente.");

      const { error: confirmError } = await supabase.rpc("confirm_billing_payment", {
        target_payment_id: newPayment.id,
        confirmed_provider_payment_id: asaasPaymentId,
        confirmation_time: payload.payment.confirmedDate || payload.payment.paymentDate || new Date().toISOString()
      });
      if (confirmError) throw confirmError;
      await sendUserNotification({ userId: localSubscription.student_id, type: "purchase_confirmed", title: "Pagamento da assinatura confirmado!", body: "Sua cobrança recorrente foi confirmada e sua assinatura está atualizada.", href: "/student" });
      await markProcessed(newPayment.id);
      return NextResponse.json({ received: true });
    }

    await markProcessed();
    return NextResponse.json({ received: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Erro inesperado ao processar evento.";
    await supabase.from("billing_payment_events").update({ processing_error: message }).eq("id", eventRow.id);
    return NextResponse.json({ error: "Webhook processing failed" }, { status: 500 });
  }
}
