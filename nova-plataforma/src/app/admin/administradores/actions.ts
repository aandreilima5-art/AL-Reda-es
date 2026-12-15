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

  const admin = createSupabaseAdminClient();
  const { data: target, error: targetError } = await admin
    .from("profiles").select("id,role").eq("id", userId).maybeSingle();

  if (targetError || !target) return { error: "A conta selecionada não foi encontrada." };
  if (target.role === "admin") return { error: "Essa conta já é administradora." };

  const { error } = await admin.from("profiles").update({ role: "admin" }).eq("id", userId);
  if (error) {
    console.error("Erro ao promover conta:", error.message);
    return { error: "Não foi possível alterar a permissão. Tente novamente." };
  }

  revalidatePath("/admin/administradores");
  revalidatePath("/admin");
  revalidatePath("/admin/alunos");
  revalidatePath("/admin/contas");
  return { success: true };
}
