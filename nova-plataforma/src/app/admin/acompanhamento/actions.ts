"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function setAccompanimentMonitor(formData: FormData) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: admin } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (admin?.role !== "admin") throw new Error("Apenas administradores podem promover monitores.");
  const profileId = String(formData.get("profile_id") || "").trim();
  const enabled = String(formData.get("enabled") || "true") === "true";
  if (!profileId) throw new Error("Selecione uma conta.");
  const { error } = await supabase.rpc("admin_set_accompaniment_monitor", {
    target_user_id: profileId,
    should_enable: enabled
  });
  if (error) throw new Error(error.message);
  revalidatePath("/admin/acompanhamento");
  revalidatePath("/acompanhamento-monitor");
  redirect("/admin/acompanhamento?saved=1");
}
