"use server";

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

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
  if (!payment) {\n    if (receiptPath) await supabase.storage.from("pix-proofs").remove([receiptPath]);\n    redirect("/planos?scholarship=1");\n  }
  redirect("/planos?submitted=1");
}
