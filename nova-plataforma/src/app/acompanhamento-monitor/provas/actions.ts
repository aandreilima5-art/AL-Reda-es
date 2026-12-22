"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

async function requireStaff() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data } = await supabase.rpc("can_manage_simulado_exams");
  if (data !== true) throw new Error("Acesso restrito à equipe de simulados.");
  return supabase;
}

export async function createExam(formData: FormData) {
  const supabase = await requireStaff();
  const title = String(formData.get("title") || "").trim();
  const count = Number(formData.get("count"));
  const alternatives = String(formData.get("alternatives") || "ABCDE");
  if (!title || title.length > 180 || !Number.isInteger(count) || count < 1 || count > 300 || !["ABCD","ABCDE"].includes(alternatives)) throw new Error("Revise os dados da prova.");
  const { data, error } = await supabase.rpc("create_simulado_exam", {target_title:title,target_count:count,target_alternatives:alternatives});
  if (error) throw new Error(error.message);
  revalidatePath("/acompanhamento-monitor/provas");
  redirect("/acompanhamento-monitor/provas?prova=" + encodeURIComponent(String(data)));
}

export async function saveExamMapping(examId: string, questions: unknown[], publish: boolean) {
  const supabase = await requireStaff();
  if (!Array.isArray(questions) || questions.length < 1 || questions.length > 300) return { error:"Quantidade de questões inválida." };
  const { error } = await supabase.rpc("save_simulado_mapping", { target_exam:examId, target_questions:questions, publish_exam:publish });
  if (error) return { error:error.message };
  revalidatePath("/acompanhamento-monitor/provas");
  revalidatePath("/acompanhamento-monitor");
  return { error:null };
}

export async function saveDiagnostic(bookingId: string, examId: string, answers: string[], notes: string, assessment:{difficulty:string;coverage:string;conclusion:string;justification:string;causes:Record<string,string>}) {
  const supabase = await requireStaff();
  const { error } = await supabase.rpc("save_simulado_with_pedagogy", {target_booking:bookingId,target_exam:examId,target_answers:answers,target_notes:notes,target_difficulty:assessment.difficulty,target_coverage:assessment.coverage,target_conclusion:assessment.conclusion,target_justification:assessment.justification,target_causes:assessment.causes});
  if (error) return { error:error.message };
  revalidatePath("/acompanhamento-monitor");
  revalidatePath("/student/acompanhamento");
  revalidatePath("/mentor");
  revalidatePath("/profissional/aluno/[id]","page");
  return { error:null };
}
