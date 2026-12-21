"use server";

import { RECIPIENT_PAGE_SIZE, type RecipientPage, type RecipientRow } from "@/lib/notifications/history";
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
  return {user,supabase};
}

export async function testNotificationEmail() {
  const {user}=await requireNotificationAdmin();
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

export async function loadNotificationRecipients(anchorId:string,page:number=0):Promise<RecipientPage> {
  // The same authenticated admin RLS policy already used to list the history
  // must also authorize each expanded dispatch. Service-role auth lookups are
  // optional enrichment only; they must never prevent showing the recipients.
  const {supabase}=await requireNotificationAdmin();
  if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(anchorId)||!Number.isInteger(page)||page<0||page>100000) {
    throw new Error("Disparo inválido.");
  }
  const {data:anchor,error:anchorError}=await supabase.from("user_notifications")
    .select("event_key,notification_type,created_at,title,body").eq("id",anchorId).maybeSingle();
  if(anchorError||!anchor) {
    console.error("[notifications] Recipient anchor",anchorError?.code||"not_found");
    throw new Error("Registro de notificação indisponível.");
  }
  let query=supabase.from("user_notifications")
    .select("id,user_id,email_status,email_error,email_sent_at,read_at,email_provider_id,email_attempt_count,email_retryable,email_expires_at",{count:"exact"});
  if(anchor.event_key) query=query.eq("event_key",anchor.event_key);
  else query=query.is("event_key",null).eq("notification_type",anchor.notification_type)
    .eq("created_at",anchor.created_at).eq("title",anchor.title).eq("body",anchor.body);
  const {data,error,count}=await query.order("id").range(page*RECIPIENT_PAGE_SIZE,(page+1)*RECIPIENT_PAGE_SIZE-1);
  if(error){
    console.error("[notifications] Recipient rows",error.code,error.message);
    throw new Error("Não foi possível carregar os destinatários.");
  }
  const items=data||[];
  const ids=[...new Set(items.map(item=>item.user_id))];
  const names=new Map<string,string>();
  if(ids.length){
    const {data:profiles,error:profileError}=await supabase.from("profiles").select("id,full_name").in("id",ids);
    if(profileError) console.error("[notifications] Recipient names",profileError.code);
    for(const p of profiles||[]) if(p.full_name) names.set(p.id,p.full_name);
  }
  let authAdmin:ReturnType<typeof createSupabaseAdminClient>|null=null;
  try{authAdmin=createSupabaseAdminClient();}catch{console.error("[notifications] Recipient email lookup unavailable");}
  const rows:RecipientRow[]=[];
  for(let i=0;i<items.length;i+=5) {
    const batch=await Promise.all(items.slice(i,i+5).map(async item=>{
      let email:string|null=null;
      try{
        if(authAdmin){
          const {data:authResult,error:authError}=await authAdmin.auth.admin.getUserById(item.user_id);
          if(authError) console.error("[notifications] Recipient email lookup",authError.status||"auth_error");
          email=authResult.user?.email||null;
        }
      }catch{/* Names/statuses remain visible even if auth lookup fails. */}
      return {...item,name:names.get(item.user_id)||null,email} as RecipientRow;
    }));
    rows.push(...batch);
  }
  return {rows,total:count??rows.length};
}
