"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function promoteSelectedAccount(userId: string) {
  if (!userId) return { error: "Selecione uma conta." };

  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Sua sessão expirou. Entre novamente." };

  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (me?.role !== "admin") return { error: "Apenas administradores podem alterar permissões." };
  if (userId === user.id) return { error: "Sua própria conta já é administradora." };

  // Valida o perfil usando a mesma sessão que carregou a lista de candidatos.
  // Isso evita divergência de leitura entre a sessão administrativa e o cliente service-role.
  const { data: target, error: targetError } = await supabase
    .from("profiles").select("id,role").eq("id", userId).maybeSingle();

  if (targetError) {
    console.error("Erro ao localizar perfil para promoção:", targetError.message);
    return { error: "Não foi possível consultar a conta selecionada. Atualize a página e tente novamente." };
  }
  if (!target) return { error: "O perfil desta conta não está mais disponível. Atualize a lista de administradores." };
  if (target.role === "admin") return { error: "Essa conta já é administradora." };

  const admin = createSupabaseAdminClient();
  const { data: updated, error: updateError } = await admin
    .from("profiles").update({ role: "admin" }).eq("id", userId).select("id").maybeSingle();
  if (updateError || !updated) {
    console.error("Erro ao promover conta:", updateError?.message || "Nenhum perfil foi atualizado.");
    return { error: "Não foi possível alterar a permissão desta conta. Verifique se o perfil está vinculado corretamente e tente novamente." };
  }

  revalidatePath("/admin/administradores");
  revalidatePath("/admin");
  revalidatePath("/admin/alunos");
  revalidatePath("/admin/contas");
  return { success: true };
}
