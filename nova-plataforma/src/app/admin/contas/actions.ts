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

export async function promoteAccountToAdmin(emailInput: string) {
  const email = String(emailInput || "").trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: "Informe um e-mail válido." };
  }

  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Sua sessão expirou. Entre novamente." };

  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (me?.role !== "admin") return { error: "Apenas administradores podem alterar permissões." };

  const admin = createSupabaseAdminClient();
  let targetUser: { id: string; email?: string } | null = null;
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 500 });
    if (error) return { error: "Não foi possível consultar as contas cadastradas." };
    const found = data.users.find((candidate) => candidate.email?.toLowerCase() === email);
    if (found) {
      targetUser = { id: found.id, email: found.email };
      break;
    }
    if (data.users.length < 500) break;
  }
  if (!targetUser) return { error: "Não encontrei uma conta cadastrada com esse e-mail. Confira o endereço utilizado no cadastro." };
  if (targetUser.id === user.id) return { error: "Sua conta já é administradora." };

  const { data: targetProfile, error: profileError } = await admin
    .from("profiles").select("id,role").eq("id", targetUser.id).maybeSingle();
  if (profileError || !targetProfile) return { error: "A conta existe, mas o perfil ainda não foi criado corretamente." };
  if (targetProfile.role === "admin") return { error: "Essa pessoa já é administradora." };

  const { error: updateError } = await admin.from("profiles").update({ role: "admin" }).eq("id", targetUser.id);
  if (updateError) {
    console.error("Erro ao promover usuário a administrador:", updateError.message);
    return { error: "Não foi possível alterar a permissão. Verifique a configuração do banco de dados." };
  }

  revalidatePath("/admin/contas");
  revalidatePath("/admin/alunos");
  revalidatePath("/admin");
  return { success: true };
}
