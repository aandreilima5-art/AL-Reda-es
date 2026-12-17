"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function markCorrectorEarningPaid(formData: FormData) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Sessão expirada.");
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (profile?.role !== "admin") throw new Error("Apenas administradores podem registrar pagamentos.");

  const earningId = String(formData.get("earning_id") || "").trim();
  const reference = String(formData.get("payment_reference") || "").trim().slice(0, 160);
  const notes = String(formData.get("payment_notes") || "").trim().slice(0, 500);
  if (!earningId) throw new Error("Lançamento de remuneração não informado.");

  const { data, error } = await supabase.from("corrector_earnings")
    .update({
      paid_at: new Date().toISOString(),
      paid_by: user.id,
      payment_reference: reference || null,
      payment_notes: notes || null
    })
    .eq("id", earningId)
    .is("paid_at", null)
    .select("id")
    .maybeSingle();

  if (error) throw new Error(`Não foi possível registrar o pagamento: ${error.message}`);
  if (!data) throw new Error("Este lançamento já foi pago ou não está disponível.");

  revalidatePath("/admin/remuneracao");
  revalidatePath("/admin/corretores");
}
