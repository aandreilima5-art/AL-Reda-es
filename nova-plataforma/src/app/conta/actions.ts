"use server";

import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function updateAccount(formData: FormData) {
  const fullName = String(formData.get("full_name") || "").trim();
  const phone = String(formData.get("phone") || "").trim();
  const email = String(formData.get("email") || "").trim().toLowerCase();

  if (!fullName || !email) redirect("/conta?erro=campos");

  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) redirect("/login");

  const { error: authError } = await supabase.auth.updateUser({
    email,
    data: { ...user.user_metadata, full_name: fullName, phone }
  });
  if (authError) redirect("/conta?erro=salvar");

  const { error: profileError } = await supabase.from("profiles").update({ full_name: fullName }).eq("id", user.id);
  if (profileError) redirect("/conta?erro=salvar");
  redirect("/conta?salvo=1");
}
