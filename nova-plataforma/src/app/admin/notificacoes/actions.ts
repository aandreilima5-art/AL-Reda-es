"use server";

import { randomUUID } from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { processNotificationQueue, dispatchDashboardNotices } from "@/lib/notifications/delivery";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function updateNotificationPreference(formData: FormData) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("role").eq("id",user.id).single();
  if (profile?.role !== "admin") throw new Error("Apenas administradores podem alterar notificações.");
  const type = String(formData.get("notification_type")||"");
  if (!type) throw new Error("Tipo de notificação inválido.");
  const { error } = await supabase.from("notification_preferences").update({
    email_enabled: formData.get("email_enabled")==="on",
    in_app_enabled: formData.get("in_app_enabled")==="on",
    updated_at: new Date().toISOString()
  }).eq("notification_type",type);
  if (error) throw new Error(error.message);
  revalidatePath("/admin/notificacoes");
  redirect("/admin/notificacoes?saved=1");
}

async function requireNotificationAdmin() {
  const supabase=await createSupabaseServerClient();
  const {data:{user}}=await supabase.auth.getUser();
  if(!user) redirect("/login");
  const {data:profile}=await supabase.from("profiles").select("role").eq("id",user.id).single();
  if(profile?.role!=="admin") throw new Error("Acesso restrito ao administrador.");
  return user;
}

export async function testNotificationEmail() {
  const user=await requireNotificationAdmin();
  const db=createSupabaseAdminClient();
  const eventKey="test:"+randomUUID();
  const {error}=await db.rpc("enqueue_notification",{
    target_user:user.id,target_event:eventKey,kind:"email_test",notice_title:"Teste de e-mail — Redações S.A.",
    notice_body:"Se você recebeu esta mensagem, o envio de e-mails da plataforma está funcionando para este endereço.",
    notice_href:"/admin/notificacoes",expires_at:new Date(Date.now()+24*60*60*1000).toISOString()
  });
  if(error) redirect("/admin/notificacoes?result=error");
  let sent=false;
  try{const result=await processNotificationQueue(eventKey,1);sent=result.sent===1;}catch(error){console.error("[notifications] Test failed",error);}
  revalidatePath("/admin/notificacoes");
  redirect("/admin/notificacoes?result="+(sent?"accepted":"failed"));
}

export async function processPendingNotifications() {
  await requireNotificationAdmin();
  let ok=false;
  try { await processNotificationQueue(undefined,20);ok=true; } catch(error){console.error("[notifications] Manual queue",error);}
  revalidatePath("/admin/notificacoes");
  redirect("/admin/notificacoes?result="+(ok?"processed":"error"));
}

export async function retryNotification(formData:FormData) {
  await requireNotificationAdmin();
  const id=String(formData.get("id")||"");
  if(!/^[a-f0-9-]{36}$/i.test(id)) redirect("/admin/notificacoes?result=error");
  const db=createSupabaseAdminClient();
  const {data,error}=await db.from("user_notifications")
    .update({email_status:"pending",email_retryable:false,email_claim_until:null,email_next_attempt_at:new Date().toISOString(),email_attempt_count:0,email_error:null})
    .eq("id",id).eq("email_status","failed").eq("email_retryable",true)
    .not("event_key","is",null).or("email_expires_at.is.null,email_expires_at.gt."+new Date().toISOString()).select("event_key").maybeSingle();
  if(error||!data?.event_key) redirect("/admin/notificacoes?result=error");
  try{await processNotificationQueue(data.event_key,1,id);}catch(error){console.error("[notifications] Retry",error);}
  revalidatePath("/admin/notificacoes");
  redirect("/admin/notificacoes?result=processed");
}

export async function sendExistingPublication(formData:FormData) {
  await requireNotificationAdmin();
  const id=String(formData.get("post_id")||"");
  if(!/^[a-f0-9-]{36}$/i.test(id)) redirect("/admin/notificacoes?result=error");
  const db=createSupabaseAdminClient();
  const {data,error}=await db.rpc("enqueue_dashboard_notices",{target_post:id,include_existing:true});
  if(error) redirect("/admin/notificacoes?result=error");
  await dispatchDashboardNotices(id,false);
  revalidatePath("/admin/notificacoes");
  redirect("/admin/notificacoes?result="+(Number(data)>0?"processed":"already"));
}
