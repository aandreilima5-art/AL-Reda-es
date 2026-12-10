"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function activateCourseEnrollment(formData:FormData) {
  const supabase=await createSupabaseServerClient();
  const {data:{user}}=await supabase.auth.getUser();
  if(!user) redirect("/login");
  const {data:profile}=await supabase.from("profiles").select("role").eq("id",user.id).single();
  if(profile?.role!=="admin") throw new Error("Apenas administradores podem criar matrículas.");
  const studentId=String(formData.get("student_id")||"").trim();
  const courseId=String(formData.get("course_id")||"").trim();
  const startsRaw=String(formData.get("starts_at")||"").trim();
  const endsRaw=String(formData.get("ends_at")||"").trim();
  const planId=String(formData.get("plan_id")||"").trim()||null;
  const note=String(formData.get("note")||"").trim().slice(0,500);
  if(!studentId||!courseId||!startsRaw) throw new Error("Selecione o aluno, o curso e a data de início.");
  const localDateTime=/^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}$/;
  if(!localDateTime.test(startsRaw)||(endsRaw&&!localDateTime.test(endsRaw))) throw new Error("Informe datas e horários válidos no fuso de Recife.");
  const starts=new Date(startsRaw+"-03:00");
  const ends=endsRaw?new Date(endsRaw+"-03:00"):null;
  if(Number.isNaN(starts.getTime())||(ends&&Number.isNaN(ends.getTime()))||(ends&&ends<=starts))
    throw new Error("O período informado é inválido.");
  const {error}=await supabase.rpc("admin_activate_course_enrollment",{
    target_student_id:studentId,target_course_id:courseId,
    enrollment_starts_at:starts.toISOString(),enrollment_ends_at:ends?.toISOString()||null,
    selected_plan_id:planId,enrollment_note:note||null
  });
  if(error) throw new Error(error.message);
  revalidatePath("/admin/matriculas");
  revalidatePath("/admin/alunos");
  revalidatePath("/student");
}
