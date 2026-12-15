import { NextRequest, NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

type AsaasCheckoutWebhook = {
  id?: string;
  event?: string;
  checkout?: {
    id?: string;
    status?: string;
    externalReference?: string;
  };
};

export async function POST(request: NextRequest) {
  const expectedToken = process.env.ASAAS_WEBHOOK_TOKEN;
  const receivedToken = request.headers.get("asaas-access-token");

  if (!expectedToken || !receivedToken || receivedToken !== expectedToken) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let payload: AsaasCheckoutWebhook;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (!payload.id || !payload.event) {
    return NextResponse.json({ error: "Invalid webhook payload" }, { status: 400 });
  }

  const supabase = createSupabaseAdminClient();

  const { error: eventError } = await supabase
    .from("billing_payment_events")
    .upsert({
      provider: "asaas",
      provider_event_id: payload.id,
      event_type: payload.event,
      payload: payload as unknown as Record<string, unknown>
    }, { onConflict: "provider,provider_event_id", ignoreDuplicates: true });

  if (eventError) {
    return NextResponse.json({ error: "Could not persist event" }, { status: 500 });
  }

  const { data: existingEvent, error: lookupEventError } = await supabase
    .from("billing_payment_events")
    .select("id,processed_at")
    .eq("provider", "asaas")
    .eq("provider_event_id", payload.id)
    .single();

  if (lookupEventError || !existingEvent) {
    return NextResponse.json({ error: "Could not read event" }, { status: 500 });
  }
  if (existingEvent.processed_at) {
    return NextResponse.json({ received: true, duplicate: true });
  }

  const checkoutId = payload.checkout?.id;
  if (!checkoutId) {
    await supabase.from("billing_payment_events")
      .update({ processed_at: new Date().toISOString(), processing_error: "Evento sem checkout.id; aguardando tratamento específico." })
      .eq("id", existingEvent.id);
    return NextResponse.json({ received: true });
  }

  const { data: payment, error: paymentError } = await supabase
    .from("billing_payments")
    .select("id,status")
    .eq("provider", "asaas")
    .eq("asaas_checkout_id", checkoutId)
    .maybeSingle();

  if (paymentError) {
    await supabase.from("billing_payment_events")
      .update({ processing_error: paymentError.message })
      .eq("id", existingEvent.id);
    return NextResponse.json({ error: "Could not locate payment" }, { status: 500 });
  }

  if (!payment) {
    await supabase.from("billing_payment_events")
      .update({ processed_at: new Date().toISOString(), processing_error: "Pagamento local ainda não localizado para este checkout." })
      .eq("id", existingEvent.id);
    return NextResponse.json({ received: true });
  }

  await supabase.from("billing_payment_events")
    .update({ payment_id: payment.id })
    .eq("id", existingEvent.id);

  if (payload.event === "CHECKOUT_PAID") {
    const { error } = await supabase.rpc("confirm_billing_payment", {
      target_payment_id: payment.id,
      confirmed_provider_payment_id: "checkout:" + checkoutId,
      confirmation_time: new Date().toISOString()
    });
    if (error) {
      await supabase.from("billing_payment_events")
        .update({ processing_error: error.message })
        .eq("id", existingEvent.id);
      return NextResponse.json({ error: "Payment confirmation failed" }, { status: 500 });
    }
  } else if (payload.event === "CHECKOUT_CANCELED" || payload.event === "CHECKOUT_EXPIRED") {
    if (payment.status === "pending") {
      await supabase.from("billing_payments")
        .update({ status: "cancelled" })
        .eq("id", payment.id)
        .eq("status", "pending");
    }
  }

  await supabase.from("billing_payment_events")
    .update({ processed_at: new Date().toISOString(), processing_error: null })
    .eq("id", existingEvent.id);

  return NextResponse.json({ received: true });
}
