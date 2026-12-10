"use server";

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";

async function adminClient() {
  const supabase=await createSupabaseServerClient();
  const {data:{user}}=await supabase.auth.getUser();
  if(!user) throw new Error("Sessão expirada.");
  const {data:profile}=await supabase.from("profiles").select("role").eq("id",user.id).single();
  if(profile?.role!=="admin") throw new Error("Apenas administradores podem gerenciar redações.");
  return {supabase,user};
}

export async function adjustStudentCredits(formData:FormData) {
  const {supabase}=await adminClient();
  const studentId=String(formData.get("student_id")||"").trim();
  const delta=Number(formData.get("credits_delta"));
  const reason=String(formData.get("reason")||"").trim().slice(0,300);
  if(!studentId||!Number.isInteger(delta)||delta===0||Math.abs(delta)>1000||reason.length<5)
    throw new Error("Informe aluno, quantidade inteira entre -1000 e 1000 e motivo (mínimo 5 caracteres).");
  const {error}=await supabase.rpc("admin_adjust_essay_credits",{
    target_student_id:studentId,credits_delta:delta,adjustment_reason:reason,request_key:randomUUID()
  });
  if(error) throw new Error(error.message);
  revalidatePath("/admin/redacoes");
  revalidatePath("/student/redacoes");
}

export async function cancelEssayAssignment(formData:FormData) {
  const {supabase}=await adminClient();
  const assignmentId=String(formData.get("assignment_id")||"").trim();
  if(!assignmentId) throw new Error("Atribuição não informada.");
  const {data:assignment,error:readError}=await supabase.from("essay_assignments")
    .select("id,essay_id,status").eq("id",assignmentId).eq("status","active").single();
  if(readError||!assignment) throw new Error("A atribuição não está ativa.");
  const {error:updateError}=await supabase.from("essay_assignments")
    .update({status:"cancelled",cancelled_at:new Date().toISOString()}).eq("id",assignmentId);
  if(updateError) throw new Error(updateError.message);
  const {error:essayError}=await supabase.from("essays")
    .update({status:"submitted"}).eq("id",assignment.essay_id).eq("status","assigned");
  if(essayError) throw new Error(essayError.message);
  revalidatePath("/admin/redacoes");
  revalidatePath("/corrector");
  revalidatePath("/student/redacoes");
  revalidatePath(`/student/redacoes/${assignment.essay_id}`);
}
