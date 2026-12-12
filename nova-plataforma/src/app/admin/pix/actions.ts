"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function savePixSettings(formData: FormData) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (profile?.role !== "admin") throw new Error("Acesso restrito ao administrador.");
  const payload = {
    pix_key: String(formData.get("pix_key") || "").trim() || null,
    pix_key_type: String(formData.get("pix_key_type") || "").trim() || null,
    pix_holder: String(formData.get("pix_holder") || "").trim() || null,
    pix_bank: String(formData.get("pix_bank") || "").trim() || null,
    payment_instructions: String(formData.get("payment_instructions") || "").trim() || null
  };
  const { error } = await supabase.from("billing_payment_settings").update(payload).eq("id", true);
  if (error) throw new Error(error.message);
  revalidatePath("/admin/pix");
  revalidatePath("/planos");
  redirect("/admin/pix?saved=1");
}
