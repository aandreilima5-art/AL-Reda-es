import "server-only";
import {after} from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { paymentReminderStillValid } from "./payment-reminders";

export const notificationFrom = () => process.env.RESEND_FROM_EMAIL?.trim() || "Redações S.A. <avisos@redacaosa.com.br>";
type QueueRow = { id:string; user_id:string; event_key:string; notification_type:string; title:string; body:string; href:string|null; email_attempt_count:number };
const safe = (value:string) => value.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]||c));
const wait = (ms:number) => new Promise(resolve=>setTimeout(resolve,ms));

export async function processNotificationQueue(eventKey?:string, limit=15, notificationId?:string,professionalOnly=false) {
  const db=createSupabaseAdminClient();
  const stop=Date.now()+45_000;
  const stats={sent:0,failed:0,disabled:0,deferred:0};
  for (let index=0;index<limit && Date.now()<stop;index++) {
    const {data,error}=professionalOnly?await db.rpc("claim_professional_notification_email"):await db.rpc("claim_notification_email",{target_event:eventKey||null,target_id:notificationId||null});
    if(error) throw error;
    const row=(data?.[0]||null) as QueueRow|null;
    if(!row) break;
    const finish=async (status:string,extra:Record<string,unknown>={})=>{
      const {error}=await db.from("user_notifications").update({email_status:status,email_claim_until:null,email_retryable:false,...extra})
        .eq("id",row.id).eq("email_attempt_count",row.email_attempt_count);
      if(error) throw error;
    };
    const fail=async(message:string,retryable:boolean)=>{
      await finish("failed",{email_error:message.slice(0,950),email_retryable:retryable});stats.failed++;
      console.error("[notifications]",row.id,message.slice(0,200));
    };
    try {
      if(row.notification_type!=="email_test"){
        const {data:pref,error:prefError}=await db.from("notification_preferences").select("email_enabled").eq("notification_type",row.notification_type).maybeSingle();
        if(prefError) throw prefError;
        if(!pref?.email_enabled){await finish("disabled",{email_error:"Canal de e-mail desativado."});stats.disabled++;continue;}
      }
      if(row.notification_type==="payment_due"){
        let valid:boolean;
        try{valid=await paymentReminderStillValid(row.event_key,row.user_id);}
        catch{await fail("Não foi possível confirmar a cobrança no Asaas. Nenhum e-mail foi enviado.",true);continue;}
        if(!valid){await finish("disabled",{email_error:"Cobrança não está mais pendente ou foi alterada."});stats.disabled++;continue;}
      }
      const key=process.env.RESEND_API_KEY;
      if(!key){await fail("RESEND_API_KEY não configurada na Vercel.",true);continue;}
      const {data:authData,error:userError}=await db.auth.admin.getUserById(row.user_id);
      if(userError){await fail("Não foi possível localizar o destinatário no Supabase.",true);continue;}
      const email=authData.user?.email;
      if(!email){await fail("Usuário não possui e-mail cadastrado.",true);continue;}
      if(row.event_key?.startsWith("manual:")&&!authData.user?.email_confirmed_at){await finish("disabled",{email_error:"E-mail não confirmado."});stats.disabled++;continue;}
      const path=row.href?.startsWith("/")&&!row.href.startsWith("//")&&!row.href.includes("\\")?row.href:"/";
      const href="https://www.redacaosa.com.br"+(row.event_key?.startsWith("professional:")?"/notificacoes/abrir?to="+encodeURIComponent(path):path);
      const payload={
        from:notificationFrom(),to:[email],subject:row.title,
        text:row.title+"\n\n"+row.body+"\n\nAcessar plataforma: "+href,
        html:`<div style="font-family:Arial,sans-serif;color:#20382d;max-width:600px;margin:auto;padding:28px"><p style="font-size:12px;font-weight:bold;letter-spacing:2px;color:#17634d">REDAÇÕES S.A.</p><h1 style="font-size:24px">${safe(row.title)}</h1><p style="line-height:1.6;white-space:pre-line">${safe(row.body)}</p><a href="${safe(href)}" style="display:inline-block;background:#174638;color:#fff;text-decoration:none;padding:13px 20px;border-radius:8px;font-weight:bold">Acessar plataforma</a></div>`
      };
      let res:Response;
      try{
        res=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json","Idempotency-Key":"rsa-notification-"+row.id},body:JSON.stringify(payload),signal:AbortSignal.timeout(10_000)});
      }catch{await fail("Envio inconclusivo por falha de conexão com o Resend. Verifique no Resend antes de reenviar.",false);continue;}
      const result=await res.json().catch(()=>null) as {id?:string;message?:string;name?:string}|null;
      if(!res.ok){
        // Provider rejection is explicit; ambiguous 5xx/409 are not retried automatically.
        const detail=(result?.message||result?.name||"Erro do provedor").replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,"[e-mail]").replace(/re_[A-Za-z0-9_-]{10,}/g,"[chave]"); 
        if(res.status===429&&row.email_attempt_count<3){
          await finish("pending",{email_error:"Limite temporário do Resend (429).",email_next_attempt_at:new Date(Date.now()+30*60_000).toISOString()});stats.deferred++;
        } else await fail("Resend "+res.status+": "+detail,[400,401,403,404,422,429].includes(res.status));
      }else if(!result?.id){
        await fail("Resend aceitou a requisição sem identificador. Verifique no painel do Resend.",false);
      }else{
        await finish("sent",{email_provider_id:result.id,email_error:null,email_sent_at:new Date().toISOString()});stats.sent++;
      }
    }catch(error){
      console.error("[notifications] Queue processing error",row.id,error instanceof Error?error.message:"database error");
      // Leave the claim for safe recovery with the same idempotency key.
      throw error;
    }
    if(index+1<limit) await wait(550);
  }
  return stats;
}

// Called only after a successful mutation in a server action. The email
// queue is durable; the daily cron also recovers pending notifications.
export function scheduleProfessionalNotificationDelivery(){
  after(async()=>{
    try{await processNotificationQueue(undefined,50,undefined,true);}
    catch(error){console.error("[notifications] Professional queue flush failed",error);}
  });
}

export async function flushNotificationEvent(eventKey:string) {
  try { await processNotificationQueue(eventKey,1); } catch(error) { console.error("[notifications] Event flush failed",error); }
}

export async function dispatchDashboardNotices(postId?:string,includeExisting=false) {
  try {
    const db=createSupabaseAdminClient();
    const {error}=await db.rpc("enqueue_dashboard_notices",{target_post:postId||null,include_existing:includeExisting});
    if(error) throw error;
    if(postId){
      const {data,error:readError}=await db.from("dashboard_content").select("notice_revision,notice_dispatched_at").eq("id",postId).maybeSingle();
      if(readError) throw readError;
      if(data?.notice_revision&&data.notice_dispatched_at) await processNotificationQueue("dashboard:"+data.notice_revision,20);
    }
  }catch(error){console.error("[notifications] Dashboard dispatch failed",error);}
}
