"use server";
import {scheduleProfessionalNotificationDelivery} from "@/lib/notifications/delivery";

import {revalidatePath} from "next/cache";
import {redirect} from "next/navigation";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";

export async function requestMentorshipSession(fd:FormData){
 const supabase=await createSupabaseServerClient();
 const {data:{user}}=await supabase.auth.getUser();
 if(!user) redirect("/login");
 const enrollmentId=String(fd.get("enrollment_id")||"").trim();
 const requestedAt=String(fd.get("requested_at")||"").trim();
 const note=String(fd.get("student_note")||"").trim().slice(0,1000);
 if(!enrollmentId||!requestedAt) throw new Error("Horário ou matrícula inválidos.");
 const {error}=await supabase.rpc("student_request_mentorship_session",{
  target_enrollment_id:enrollmentId,
  requested_start:requestedAt,
  student_message:note||null
 });
 if(error) throw new Error(error.message);
 scheduleProfessionalNotificationDelivery();
 revalidatePath("/student/calendario");
 revalidatePath("/student/mentoria"); revalidatePath("/mentor/agenda");
}


export async function updateStudentGoalStatus(fd:FormData){
 const supabase=await createSupabaseServerClient();
 const {data:{user}}=await supabase.auth.getUser();
 if(!user) redirect("/login");
 const goalId=String(fd.get("goal_id")||"").trim();
 const status=String(fd.get("status")||"");
 if(!goalId||!["pending","completed"].includes(status)) throw new Error("Meta inválida.");
 const {data:goal,error:goalError}=await supabase.from("mentorship_goals").select("id,enrollment_id").eq("id",goalId).single();
 if(goalError||!goal) throw new Error("Meta não encontrada.");
 const {data:enrollment}=await supabase.from("mentorship_enrollments").select("id").eq("id",goal.enrollment_id).eq("student_id",user.id).eq("status","active").maybeSingle();
 if(!enrollment) throw new Error("Você não tem acesso a esta meta.");
 const {error}=await supabase.from("mentorship_goals").update({status,updated_at:new Date().toISOString()}).eq("id",goalId);
 if(error) throw new Error(error.message);
 revalidatePath("/student");
 revalidatePath("/student/calendario");
 revalidatePath("/student/mentoria");
}

export async function updateStudentDailyTaskStatus(fd:FormData){
 const supabase=await createSupabaseServerClient();
 const {data:{user}}=await supabase.auth.getUser();
 if(!user) redirect("/login");
 const taskId=String(fd.get("task_id")||"").trim();
 const status=String(fd.get("status")||"");
 if(!taskId||!["pending","completed"].includes(status)) throw new Error("Atividade inválida.");
 const {error}=await supabase.rpc("student_update_daily_task_status",{
  target_task_id:taskId,target_status:status
 });
 if(error) throw new Error(error.message);
 revalidatePath("/student/calendario");
 revalidatePath("/student/mentoria"); revalidatePath("/student"); revalidatePath("/mentor");
}


export async function selectMentorshipMentor(fd:FormData){
 const supabase=await createSupabaseServerClient();
 const {data:{user}}=await supabase.auth.getUser();
 if(!user) redirect("/login");
 const enrollmentId=String(fd.get("enrollment_id")||"").trim();
 const mentorId=String(fd.get("mentor_id")||"").trim();
 if(!enrollmentId||!mentorId) throw new Error("Selecione um mentor disponível.");
 const {error}=await supabase.rpc("student_select_mentorship_mentor",{
  target_enrollment_id:enrollmentId,target_mentor_id:mentorId
 });
 if(error) throw new Error(error.message);
 scheduleProfessionalNotificationDelivery();
 revalidatePath("/student/calendario");
 revalidatePath("/student/mentoria");
 revalidatePath("/mentor");
 revalidatePath("/student");
}


export async function cancelMonthlyMentorshipSubscription(fd:FormData){
 const supabase=await createSupabaseServerClient();
 const {data:{user}}=await supabase.auth.getUser();
 if(!user) redirect("/login");
 const subscriptionId=String(fd.get("subscription_id")||"").trim();
 if(!subscriptionId) throw new Error("Assinatura não identificada.");
 const {data:subscription,error}=await supabase.from("billing_subscriptions")
  .select("id,provider_subscription_id,status,payment_mode,payment_option_code_snapshot")
  .eq("id",subscriptionId).eq("student_id",user.id).single();
 if(error||!subscription) throw new Error("Assinatura não encontrada.");
 if(subscription.payment_mode!=="recurring"||subscription.payment_option_code_snapshot!=="monthly_recurring")
  throw new Error("Esta ação está disponível apenas para a mentoria mensal sem fidelidade.");
 if(subscription.status!=="active"||!subscription.provider_subscription_id)
  throw new Error("A assinatura ainda não está ativa no Asaas ou já foi encerrada.");
 const apiKey=process.env.ASAAS_API_KEY;
 if(!apiKey) throw new Error("A integração de pagamentos não está configurada.");
 const apiBase=process.env.ASAAS_ENVIRONMENT==="sandbox"?"https://api-sandbox.asaas.com/v3":"https://api.asaas.com/v3";
 const response=await fetch(apiBase+"/subscriptions/"+encodeURIComponent(subscription.provider_subscription_id),{
  method:"DELETE",
  headers:{accept:"application/json",access_token:apiKey,"User-Agent":"RedacoesSA/1.0"},
  cache:"no-store"
 });
 if(!response.ok){
  const body=await response.text();
  throw new Error("O Asaas não conseguiu cancelar a recorrência: "+body.slice(0,300));
 }
 const admin=createSupabaseAdminClient();
 const {error:updateError}=await admin.from("billing_subscriptions")
  .update({status:"cancelled",cancelled_at:new Date().toISOString(),cancel_at_period_end:false})
  .eq("id",subscription.id);
 if(updateError) throw new Error("A recorrência foi encerrada no Asaas, mas não foi possível atualizar o histórico local. A equipe fará a conciliação.");
 revalidatePath("/student/calendario");
 revalidatePath("/student/mentoria"); revalidatePath("/student/planos-creditos");
 revalidatePath("/student");
}
