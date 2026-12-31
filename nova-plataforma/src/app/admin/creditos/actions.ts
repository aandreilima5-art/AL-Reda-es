"use server";

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { uuidPattern } from "./wallets";

const ADJUSTMENT_RPCS = {
  essay: "admin_adjust_essay_credits",
  monitoring: "admin_adjust_monitoring_credits",
  mentorship: "admin_adjust_mentorship_credits",
  privateLesson: "admin_adjust_private_lesson_credits",
  individual: "admin_adjust_individual_monitoring_credits",
  interactive: "admin_adjust_interactive_monitoring_credits",
  accompaniment: "admin_adjust_accompaniment_credits",
  monitoringLimit: "admin_set_monitoring_limit",
} as const;

export type AdjustmentState = { error?: string; success?: string };

export async function adjustCreditWallet(_previous: AdjustmentState, formData: FormData): Promise<AdjustmentState> {
  const studentId = String(formData.get("student_id") || "").trim();
  const wallet = String(formData.get("wallet") || "");
  const amountText = String(formData.get("amount") || "").trim();
  const amount = Number(amountText);
  const reason = String(formData.get("reason") || "").trim();
  const limit = wallet === "monitoringLimit";

  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (profile?.role !== "admin") return { error: "Apenas administradores podem gerenciar créditos." };

  if (!uuidPattern.test(studentId)) return { error: "Selecione um aluno válido." };
  if (!Object.prototype.hasOwnProperty.call(ADJUSTMENT_RPCS, wallet)) return { error: "Selecione uma carteira disponível para ajuste." };
  if (!amountText || !Number.isInteger(amount) || (limit ? amount < 0 || amount > 500 : amount === 0 || Math.abs(amount) > 500)) {
    return { error: limit ? "Informe um limite inteiro de 0 a 500." : "Informe uma quantidade inteira entre -500 e 500, diferente de zero." };
  }
  if (reason.length < 4 || reason.length > 240) return { error: "Informe um motivo entre 4 e 240 caracteres." };

  const { data: student, error: studentError } = await supabase.from("profiles").select("id").eq("id", studentId).eq("role", "student").maybeSingle();
  if (studentError || !student) return { error: "Aluno não encontrado ou indisponível." };

  const rpc = ADJUSTMENT_RPCS[wallet as keyof typeof ADJUSTMENT_RPCS];
  const { error } = await supabase.rpc(rpc, {
    target_student_id: studentId,
    ...(limit ? { target_limit: amount } : { credits_delta: amount }),
    adjustment_reason: reason,
    request_key: randomUUID(),
  });
  if (error) {
    if (wallet === "monitoring" && (error.code === "PGRST202" || error.code === "42883")) return { error: "O ajuste da carteira de monitoria precisa da migration 202612210010 no Supabase." };
    return { error: error.message };
  }

  for (const path of ["/admin/creditos", "/admin/alunos", "/admin/redacoes", "/student", "/student/historico", "/student/redacoes", "/student/monitoria", "/student/acompanhamento", "/student/mentoria", "/student/mentorias", "/student/aulas-particulares", "/student/monitoria-interativa"]) {
    revalidatePath(path);
  }
  return { success: limit ? "Limite de agendamentos atualizado." : "Ajuste registrado no extrato." };
}
