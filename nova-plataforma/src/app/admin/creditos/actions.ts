"use server";

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

async function requireAdmin() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (profile?.role !== "admin") throw new Error("Apenas administradores podem gerenciar créditos.");
  return supabase;
}

export async function adjustStudentCredits(formData: FormData) {
  const studentId = String(formData.get("student_id") || "").trim();
  const delta = Number(formData.get("credits_delta"));
  const reason = String(formData.get("reason") || "").trim();

  if (!studentId) throw new Error("Selecione um aluno.");
  if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 500) {
    throw new Error("Informe uma quantidade inteira entre -500 e 500, diferente de zero.");
  }
  if (reason.length < 4 || reason.length > 240) {
    throw new Error("O motivo deve ter entre 4 e 240 caracteres.");
  }

  const supabase = await requireAdmin();
  const { error } = await supabase.rpc("admin_adjust_essay_credits", {
    target_student_id: studentId,
    credits_delta: delta,
    adjustment_reason: reason,
    request_key: randomUUID()
  });
  if (error) throw new Error(error.message);

  revalidatePath("/admin/creditos");
  revalidatePath("/admin/alunos");
  revalidatePath("/student/redacoes");
  revalidatePath("/student/monitoria");
  redirect("/admin/creditos?updated=1");
}

export async function setStudentMonitoringLimit(formData: FormData) {
  const studentId = String(formData.get("student_id") || "").trim();
  const limit = Number(formData.get("monitoring_limit"));
  const reason = String(formData.get("monitoring_reason") || "").trim();

  if (!studentId) throw new Error("Selecione um aluno.");
  if (!Number.isInteger(limit) || limit < 0 || limit > 500) {
    throw new Error("O limite deve ser um número inteiro entre 0 e 500.");
  }
  if (reason.length < 4 || reason.length > 240) {
    throw new Error("Informe um motivo com pelo menos 4 caracteres.");
  }

  const supabase = await requireAdmin();
  const { error } = await supabase.rpc("admin_set_monitoring_limit", {
    target_student_id: studentId,
    target_limit: limit,
    adjustment_reason: reason,
    request_key: randomUUID()
  });
  if (error) throw new Error(error.message);

  revalidatePath("/admin/creditos");
  revalidatePath("/student/monitoria");
  redirect("/admin/creditos?limit_updated=1");
}
export async function adjustStudentAccompanimentCredits(formData: FormData) {
  const studentId = String(formData.get("student_id") || "").trim();
  const delta = Number(formData.get("accompaniment_credits_delta"));
  const reason = String(formData.get("accompaniment_reason") || "").trim();
  if (!studentId) throw new Error("Selecione um aluno.");
  if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 500) throw new Error("Informe uma quantidade inteira entre -500 e 500.");
  if (reason.length < 4 || reason.length > 240) throw new Error("Informe um motivo entre 4 e 240 caracteres.");
  const supabase = await requireAdmin();
  const { error } = await supabase.rpc("admin_adjust_accompaniment_credits", {
    target_student_id: studentId,
    credits_delta: delta,
    adjustment_reason: reason,
    request_key: randomUUID()
  });
  if (error) throw new Error(error.message);
  revalidatePath("/admin/creditos");
  revalidatePath("/student/acompanhamento");
  redirect("/admin/creditos?accompaniment_updated=1");
}


export async function adjustStudentPrivateLessonCredits(formData: FormData) {
  const studentId = String(formData.get("student_id") || "").trim();
  const delta = Number(formData.get("private_lesson_credits_delta"));
  const reason = String(formData.get("private_lesson_reason") || "").trim();
  if (!studentId) throw new Error("Selecione um aluno.");
  if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 500) throw new Error("Informe uma quantidade inteira entre -500 e 500.");
  if (reason.length < 4 || reason.length > 240) throw new Error("Informe um motivo entre 4 e 240 caracteres.");
  const supabase = await requireAdmin();
  const { error } = await supabase.rpc("admin_adjust_private_lesson_credits", {
    target_student_id: studentId, credits_delta: delta, adjustment_reason: reason, request_key: randomUUID()
  });
  if (error) throw new Error(error.message);
  revalidatePath("/admin/creditos");
  revalidatePath("/student/aulas-particulares");
  redirect("/admin/creditos?private_lesson_updated=1");
}

export async function adjustStudentInteractiveMonitoringCredits(formData: FormData) {
  const studentId = String(formData.get("student_id") || "").trim();
  const delta = Number(formData.get("interactive_monitoring_credits_delta"));
  const reason = String(formData.get("interactive_monitoring_reason") || "").trim();
  if (!studentId) throw new Error("Selecione um aluno.");
  if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 500) throw new Error("Informe uma quantidade inteira entre -500 e 500.");
  if (reason.length < 4 || reason.length > 240) throw new Error("Informe um motivo entre 4 e 240 caracteres.");
  const supabase = await requireAdmin();
  const { error } = await supabase.rpc("admin_adjust_interactive_monitoring_credits", {
    target_student_id: studentId, credits_delta: delta, adjustment_reason: reason, request_key: randomUUID()
  });
  if (error) throw new Error(error.message);
  revalidatePath("/admin/creditos");
  revalidatePath("/student/monitoria-interativa");
  redirect("/admin/creditos?interactive_monitoring_updated=1");
}

export async function adjustStudentMentorshipCredits(formData: FormData) {
  const studentId = String(formData.get("student_id") || "").trim();
  const delta = Number(formData.get("mentorship_credits_delta"));
  const reason = String(formData.get("mentorship_reason") || "").trim();
  if (!studentId) throw new Error("Selecione um aluno.");
  if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 500) throw new Error("Informe uma quantidade inteira entre -500 e 500.");
  if (reason.length < 4 || reason.length > 240) throw new Error("Informe um motivo entre 4 e 240 caracteres.");
  const supabase = await requireAdmin();
  const { error } = await supabase.rpc("admin_adjust_mentorship_credits", {
    target_student_id: studentId, credits_delta: delta, adjustment_reason: reason, request_key: randomUUID()
  });
  if (error) throw new Error(error.message);
  revalidatePath("/admin/creditos");
  revalidatePath("/student/mentoria");
  revalidatePath("/student/mentorias");
  redirect("/admin/creditos?mentorship_updated=1");
}
