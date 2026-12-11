"use server";

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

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

  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (profile?.role !== "admin") throw new Error("Apenas administradores podem ajustar créditos.");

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
  redirect("/admin/creditos?updated=1");
}
