"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function updateNotificationPreference(formData: FormData) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("role").eq("id",user.id).single();
  if (profile?.role !== "admin") throw new Error("Apenas administradores podem alterar notificações.");
  const type = String(formData.get("notification_type")||"");
  if (!type) throw new Error("Tipo de notificação inválido.");
  const { error } = await supabase.from("notification_preferences").update({
    email_enabled: formData.get("email_enabled")==="on",
    in_app_enabled: formData.get("in_app_enabled")==="on",
    updated_at: new Date().toISOString()
  }).eq("notification_type",type);
  if (error) throw new Error(error.message);
  revalidatePath("/admin/notificacoes");
  redirect("/admin/notificacoes?saved=1");
}
