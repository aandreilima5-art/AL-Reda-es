"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function setTeacherAccess(formData: FormData) {
  const profileId = String(formData.get("profile_id") || "");
  const enabled = String(formData.get("enabled") || "") === "true";
  if (!profileId) redirect("/admin/professores/acessos?error=invalid");

  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: admin } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (admin?.role !== "admin") redirect("/");

  const { error } = await supabase.rpc("set_private_teacher_access", {
    target_profile_id: profileId,
    enabled
  });
  if (error) redirect("/admin/professores/acessos?error=save");

  revalidatePath("/admin/professores/acessos");
  revalidatePath("/profissional");
  revalidatePath("/professor");
  redirect("/admin/professores/acessos?saved=1");
}
