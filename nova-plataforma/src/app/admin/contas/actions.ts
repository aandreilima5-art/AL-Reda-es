"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function deletePlatformAccount(userId: string) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Sua sessão expirou. Entre novamente." };

  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (me?.role !== "admin") return { error: "Apenas administradores podem excluir contas." };
  if (!userId || userId === user.id) return { error: "Não é permitido excluir sua própria conta." };

  const { data: target, error: targetError } = await supabase
    .from("profiles").select("id,role").eq("id", userId).maybeSingle();
  if (targetError || !target) return { error: "Essa conta não foi encontrada ou já foi excluída." };
  if (target.role === "admin") return { error: "Por segurança, contas de administrador não podem ser excluídas por esta opção." };

  const admin = createSupabaseAdminClient();
  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error) {
    console.error("Erro ao excluir conta da plataforma:", error.message);
    return { error: "Não foi possível excluir esta conta. Pode haver registros vinculados que precisam ser tratados antes." };
  }

  revalidatePath("/admin/contas");
  revalidatePath("/admin/alunos");
  revalidatePath("/admin");
  return { success: true };
}
