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
  const file = formData.get("receipt");
  if (!(file instanceof File) || file.size < 1 || file.size > 5 * 1024 * 1024) {
    throw new Error("Envie um comprovante de até 5 MB.");
  }
  const allowed = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
  if (!allowed.includes(file.type)) throw new Error("Formato inválido. Envie JPG, PNG, WEBP ou PDF.");
  const extension = file.type === "application/pdf" ? "pdf" : file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
  const path = user.id + "/" + randomUUID() + "." + extension;
  const { error: uploadError } = await supabase.storage.from("pix-proofs").upload(path, file, {
    contentType: file.type, upsert: false
  });
  if (uploadError) throw new Error("Não foi possível enviar o comprovante: " + uploadError.message);
  const { error } = await supabase.rpc("submit_manual_pix_payment", {
    target_product_id: productId,
    target_receipt_path: path
  });
  if (error) {
    await supabase.storage.from("pix-proofs").remove([path]);
    throw new Error(error.message);
  }
  revalidatePath("/admin/pagamentos");
  revalidatePath("/student");
  redirect("/planos?submitted=1");
}
