"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function promoteSelectedAccount(formData: FormData) {
  const userId = String(formData.get("user_id") || "");
  if (!userId) redirect("/admin/administradores?status=select");

  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (me?.role !== "admin") redirect("/");

  if (userId === user.id) redirect("/admin/administradores?status=self");

  const admin = createSupabaseAdminClient();
  const { data: target, error: targetError } = await admin
    .from("profiles").select("id,role").eq("id", userId).maybeSingle();

  if (targetError || !target) redirect("/admin/administradores?status=missing");
  if (target.role === "admin") redirect("/admin/administradores?status=already");

  const { error } = await admin.from("profiles").update({ role: "admin" }).eq("id", userId);
  if (error) {
    console.error("Erro ao promover conta:", error.message);
    redirect("/admin/administradores?status=error");
  }

  revalidatePath("/admin/administradores");
  revalidatePath("/admin");
  revalidatePath("/admin/alunos");
  revalidatePath("/admin/contas");
  redirect("/admin/administradores?status=success");
}
