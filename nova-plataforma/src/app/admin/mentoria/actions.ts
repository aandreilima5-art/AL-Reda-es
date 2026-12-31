"use server";
import {scheduleProfessionalNotificationDelivery} from "@/lib/notifications/delivery";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
async function adminClient(){const supabase=await createSupabaseServerClient();const {data:{user}}=await supabase.auth.getUser();if(!user)redirect("/login");const {data:p}=await supabase.from("profiles").select("role").eq("id",user.id).single();if(p?.role!=="admin")redirect("/");return {supabase,user};}

export async function createMentorshipEnrollment(fd:FormData){
 const {supabase,user}=await adminClient();
 const student=String(fd.get("student_id")||"").trim(),mentor=String(fd.get("mentor_id")||"").trim(),productId=String(fd.get("product_id")||"").trim();
 if(!student||!productId)throw new Error("Selecione aluno e plano.");
 const {data:s}=await supabase.from("profiles").select("id,role").eq("id",student).single();
 if(s?.role!=="student")throw new Error("A conta selecionada não é um aluno.");
 const {data:product}=await supabase.from("billing_products").select("id,mentorship_credits,is_active,display_location").eq("id",productId).single();
 if(!product||!product.is_active||product.mentorship_credits<1||!["mentoria","both"].includes(product.display_location))throw new Error("Selecione um plano ativo que ofereça créditos de mentoria.");
 if(mentor){const {data:m}=await supabase.from("profiles").select("id,role").eq("id",mentor).single();const {data:ma}=await supabase.from("mentor_profiles").select("is_enabled").eq("profile_id",mentor).maybeSingle();if(!m||(m.role!=="mentor"&&ma?.is_enabled!==true))throw new Error("A conta selecionada não tem acesso de mentor.");}
 const {error}=await supabase.from("mentorship_enrollments").insert({student_id:student,mentor_id:mentor||null,billing_product_id:productId,status:"active",starts_at:new Date().toISOString(),created_by:user.id});
 if(error)throw new Error(error.message);
 scheduleProfessionalNotificationDelivery();
 revalidatePath("/admin/mentoria");revalidatePath("/student/mentoria");revalidatePath("/mentor");redirect("/admin/mentoria?enrolled=1");
}

export async function promoteMentor(fd:FormData){
 const {supabase}=await adminClient();const profileId=String(fd.get("profile_id")||"");
 if(!profileId)throw new Error("Selecione uma conta.");
 const {error}=await supabase.rpc("set_mentor_access",{target_profile_id:profileId,enabled:true});
 if(error)throw new Error(error.message);
 revalidatePath("/admin/mentoria");revalidatePath("/mentor");redirect("/admin/mentoria?mentor=1");
}

export async function assignMentorshipMentor(fd:FormData){
 const {supabase}=await adminClient();const enrollmentId=String(fd.get("enrollment_id")||"").trim(),mentorId=String(fd.get("mentor_id")||"").trim();
 if(!enrollmentId||!mentorId)throw new Error("Selecione a matrícula e o mentor.");
 const {data:mentor}=await supabase.from("profiles").select("id,role").eq("id",mentorId).single();
 const {data:mentorAccess}=await supabase.from("mentor_profiles").select("is_enabled").eq("profile_id",mentorId).maybeSingle();
 if(!mentor||(mentor.role!=="mentor"&&mentorAccess?.is_enabled!==true))throw new Error("A conta selecionada não tem acesso de mentor.");
 const {error}=await supabase.from("mentorship_enrollments").update({mentor_id:mentorId}).eq("id",enrollmentId);
 if(error)throw new Error(error.message);
 scheduleProfessionalNotificationDelivery();
 revalidatePath("/admin/mentoria");revalidatePath("/mentor");revalidatePath("/mentor/agenda");revalidatePath("/student/mentoria");
}

export async function saveMentorshipCardNotice(fd:FormData){
 const {supabase,user}=await adminClient(),id=String(fd.get("enrollment_id")||"").trim(),notice=String(fd.get("notice")||"").trim();
 if(!/^[0-9a-f-]{36}$/i.test(id)||notice.length>500)redirect("/admin/mentoria?notice_error=1");
 const {error}=notice?await supabase.from("mentorship_card_notices").upsert({enrollment_id:id,notice,updated_by:user.id,updated_at:new Date().toISOString()},{onConflict:"enrollment_id"}):await supabase.from("mentorship_card_notices").delete().eq("enrollment_id",id);
 if(error)redirect("/admin/mentoria?notice_error=1");
 revalidatePath("/admin/mentoria");revalidatePath("/mentor");redirect("/admin/mentoria?notice_saved=1");
}
