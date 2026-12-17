"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
async function adminClient(){const supabase=await createSupabaseServerClient();const {data:{user}}=await supabase.auth.getUser();if(!user)redirect("/login");const {data:p}=await supabase.from("profiles").select("role").eq("id",user.id).single();if(p?.role!=="admin")redirect("/");return {supabase,user};}
export async function createMentorshipPlan(fd:FormData){const {supabase,user}=await adminClient();const title=String(fd.get("title")||"").trim(),description=String(fd.get("description")||"").trim(),price=Number(fd.get("price")||0),duration=Number(fd.get("duration")||30);if(!title||!Number.isFinite(price)||price<0||!Number.isInteger(duration)||duration<1)throw new Error("Confira os dados do plano.");const {error}=await supabase.from("mentorship_plans").insert({title,description,price_cents:Math.round(price*100),duration_days:duration,created_by:user.id,active:true});if(error)throw new Error(error.message);revalidatePath("/admin/mentoria");redirect("/admin/mentoria?created=1");}
export async function createMentorshipEnrollment(fd:FormData){const {supabase,user}=await adminClient();const student=String(fd.get("student_id")||""),mentor=String(fd.get("mentor_id")||""),plan=String(fd.get("plan_id")||"");if(!student||!plan)throw new Error("Selecione aluno e plano.");const {data:s}=await supabase.from("profiles").select("id,role").eq("id",student).single();if(s?.role!=="student")throw new Error("A conta selecionada não é um aluno.");if(mentor){const {data:m}=await supabase.from("profiles").select("id,role").eq("id",mentor).single();const {data:ma}=await supabase.from("mentor_profiles").select("is_enabled").eq("profile_id",mentor).maybeSingle();if(!m || (m.role!=="mentor" && ma?.is_enabled!==true))throw new Error("A conta selecionada não tem acesso de mentor.");}const {error}=await supabase.from("mentorship_enrollments").insert({student_id:student,mentor_id:mentor||null,plan_id:plan,status:"active",starts_at:new Date().toISOString(),created_by:user.id});if(error)throw new Error(error.message);revalidatePath("/admin/mentoria");revalidatePath("/student/mentoria");redirect("/admin/mentoria?enrolled=1");}

export async function promoteMentor(fd:FormData){
 const {supabase}=await adminClient();
 const profileId=String(fd.get("profile_id")||"");
 if(!profileId) throw new Error("Selecione uma conta.");
 const {error}=await supabase.rpc("set_mentor_access",{target_profile_id:profileId,enabled:true});
 if(error) throw new Error(error.message);
 revalidatePath("/admin/mentoria");
 revalidatePath("/mentor");
 redirect("/admin/mentoria?mentor=1");
}

export async function assignMentorshipMentor(fd:FormData){
 const {supabase}=await adminClient();
 const enrollmentId=String(fd.get("enrollment_id")||"").trim();
 const mentorId=String(fd.get("mentor_id")||"").trim();
 if(!enrollmentId||!mentorId) throw new Error("Selecione a matrícula e o mentor.");
 const {data:mentor}=await supabase.from("profiles").select("id,role").eq("id",mentorId).single();
 const {data:mentorAccess}=await supabase.from("mentor_profiles").select("is_enabled").eq("profile_id",mentorId).maybeSingle();
 if(!mentor || (mentor.role!=="mentor" && mentorAccess?.is_enabled!==true)) throw new Error("A conta selecionada não tem acesso de mentor.");
 const {error}=await supabase.from("mentorship_enrollments").update({mentor_id:mentorId}).eq("id",enrollmentId);
 if(error) throw new Error(error.message);
 revalidatePath("/admin/mentoria"); revalidatePath("/mentor"); revalidatePath("/mentor/agenda"); revalidatePath("/student/mentoria");
}
