"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function promoteSelectedAccount(userId: string) {
  if (!userId) return { error: "Selecione uma conta." };

  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return { error: "Sua sessão expirou. Entre novamente." };
  if (userId === user.id) return { error: "Sua própria conta já é administradora." };

  // A função SQL valida novamente o administrador no banco e altera somente
  // o perfil solicitado, sem depender da service-role key no servidor.
  const { data: promoted, error } = await supabase.rpc(
    "promote_profile_to_admin",
    { target_user_id: userId }
  );

  if (error) {
    console.error("Erro ao promover conta:", {
      code: error.code,
      message: error.message,
      details: error.details,
      hint: error.hint
    });
    if (error.message?.includes("not_admin")) {
      return { error: "Sua conta não possui permissão administrativa para realizar esta ação." };
    }
    if (error.message?.includes("profile_not_found")) {
      return { error: "O perfil selecionado não foi encontrado. Atualize a página e tente novamente." };
    }
    if (error.message?.includes("already_admin")) {
      return { error: "Essa conta já é administradora." };
    }
    return { error: `Não foi possível promover a conta (código ${error.code || "desconhecido"}). Confira a migration de permissões no Supabase e tente novamente.` };
  }

  if (promoted !== true) {
    return { error: "Nenhuma alteração foi realizada. Atualize a lista e tente novamente." };
  }

  revalidatePath("/admin/administradores");
  revalidatePath("/admin");
  revalidatePath("/admin/alunos");
  revalidatePath("/admin/contas");
  return { success: true };
}
