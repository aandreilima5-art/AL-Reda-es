"use server";

import { flushNotificationEvent } from "@/lib/notifications/delivery";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

async function adminClient() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (data?.role !== "admin") throw new Error("Acesso restrito ao administrador.");
  return supabase;
}

export async function approvePixPayment(formData: FormData) {
  const supabase = await adminClient();
  const id = String(formData.get("payment_id") || "");
  if (!id) throw new Error("Pagamento não identificado.");
  const { error } = await supabase.rpc("confirm_billing_payment", {
    target_payment_id: id,
    confirmed_provider_payment_id: "manual_pix:" + id,
    confirmation_time: new Date().toISOString()
  });
  if (error) throw new Error(error.message);
  await flushNotificationEvent("purchase:"+id);
  revalidatePath("/admin/pagamentos");
  revalidatePath("/admin/creditos");
  redirect("/admin/pagamentos?updated=approved");
}

export async function rejectPixPayment(formData: FormData) {
  const supabase = await adminClient();
  const id = String(formData.get("payment_id") || "");
  const { error } = await supabase.rpc("reject_manual_pix_payment", { target_payment_id: id });
  if (error) throw new Error(error.message);
  revalidatePath("/admin/pagamentos");
  redirect("/admin/pagamentos?updated=rejected");
}
