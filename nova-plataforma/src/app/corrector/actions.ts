"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

async function requireCorrector() {
  const supabase=await createSupabaseServerClient();
  const {data:{user}}=await supabase.auth.getUser();
  if(!user) redirect("/login");
  const {data:profile}=await supabase.from("profiles").select("role").eq("id",user.id).single();
  if(profile?.role!=="corrector") throw new Error("Acesso exclusivo para corretores.");
  return {supabase,user};
}

export async function saveCorrection(formData:FormData) {
  const assignmentId=String(formData.get("assignment_id")||"").trim();
  const essayId=String(formData.get("essay_id")||"").trim();
  const status=String(formData.get("status")||"draft");
  const feedback=String(formData.get("general_feedback")||"").trim();
  const scoreRaw=String(formData.get("score")||"").trim();
  if(!assignmentId||!essayId) throw new Error("Identificação da redação inválida.");
  if(!["draft","in_progress","completed"].includes(status)) throw new Error("Status de correção inválido.");
  const score=scoreRaw===""?null:Number(scoreRaw);
  if(score!==null&&(!Number.isFinite(score)||score<0||score>1000)) throw new Error("Pontuação inválida.");
  if(status==="completed"&&!feedback) throw new Error("Inclua um parecer geral antes de concluir a correção.");
  const {supabase,user}=await requireCorrector();
  const {data:assignment,error:assignmentError}=await supabase.from("essay_assignments")
    .select("id,essay_id,corrector_id,status").eq("id",assignmentId).eq("essay_id",essayId)
    .eq("corrector_id",user.id).eq("status","active").single();
  if(assignmentError||!assignment) throw new Error("Esta redação não está mais atribuída a você.");
  const {data:existing}=await supabase.from("essay_corrections").select("id")
    .eq("assignment_id",assignmentId).maybeSingle();
  const payload={
    essay_id:essayId,assignment_id:assignmentId,corrector_id:user.id,status,
    score,general_feedback:feedback||null,
    started_at:status==="draft"?null:new Date().toISOString(),
    completed_at:status==="completed"?new Date().toISOString():null
  };
  const result=existing
    ? await supabase.from("essay_corrections").update(payload).eq("id",existing.id)
    : await supabase.from("essay_corrections").insert(payload);
  if(result.error) throw new Error(`Não foi possível salvar a correção: ${result.error.message}`);
  revalidatePath("/corrector");
  revalidatePath(`/corrector/redacoes/${assignmentId}`);
  if(status==="completed") redirect("/corrector?completed=1");
}
