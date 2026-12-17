"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

async function requireAdmin() {
 const s=await createSupabaseServerClient(); const {data:{user}}=await s.auth.getUser();
 if(!user) redirect("/login");
 const {data:p}=await s.from("profiles").select("role").eq("id",user.id).maybeSingle();
 if(p?.role!=="admin") redirect("/");
 return s;
}
export async function createPrivateLessonSubject(fd:FormData){
 const s=await requireAdmin(); const name=String(fd.get("name")||"").trim().slice(0,100);
 if(!name) redirect("/admin/professores/disciplinas?error=nome");
 const {error}=await s.from("private_lesson_subjects").insert({name,display_order:Number(fd.get("display_order")||0)});
 if(error) redirect("/admin/professores/disciplinas?error=disciplina");
 revalidatePath("/admin/professores/disciplinas"); revalidatePath("/student/aulas"); redirect("/admin/professores/disciplinas?saved=1");
}
export async function linkTeacherSubject(fd:FormData){
 const s=await requireAdmin(); const teacher_id=String(fd.get("teacher_id")||""); const subject_id=String(fd.get("subject_id")||"");
 if(!teacher_id||!subject_id) redirect("/admin/professores/disciplinas?error=vinculo");
 const {error}=await s.from("private_lesson_teacher_subjects").upsert({teacher_id,subject_id,is_active:true},{onConflict:"teacher_id,subject_id"});
 if(error) redirect("/admin/professores/disciplinas?error=vinculo");
 revalidatePath("/admin/professores/disciplinas"); revalidatePath("/student/aulas"); revalidatePath("/professor"); redirect("/admin/professores/disciplinas?saved=1");
}
export async function unlinkTeacherSubject(fd:FormData){
 const s=await requireAdmin(); const teacher_id=String(fd.get("teacher_id")||""); const subject_id=String(fd.get("subject_id")||"");
 const {error}=await s.from("private_lesson_teacher_subjects").update({is_active:false}).eq("teacher_id",teacher_id).eq("subject_id",subject_id);
 if(error) redirect("/admin/professores/disciplinas?error=desvinculo");
 revalidatePath("/admin/professores/disciplinas"); revalidatePath("/student/aulas"); redirect("/admin/professores/disciplinas?saved=1");
}
