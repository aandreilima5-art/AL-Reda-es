"use server";

import { RECIPIENT_PAGE_SIZE, type RecipientPage, type RecipientRow } from "@/lib/notifications/history";
import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { after } from "next/server";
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
    .select("id,user_id,email_status,email_error,email_sent_at,read_at,email_provider_id,email_attempt_count,email_retryable,email_expires_at,in_app_visible",{count:"exact"});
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


type ManualNoticeInput={audience:string;subject:string;message:string};
type ManualNoticeResult={ok:true;count:number;token:string}|{ok:false;error:string};
type ManualSendResult={ok:true;count:number}|{ok:false;error:string};
const manualAudiences=new Set(["students","accounts","team","all","me"]);
const MANUAL_LIMIT=1000;
const NOTICE_PATH="/admin/notificacoes";
const noticeError=(error:string)=>({ok:false as const,error});
function logManualError(operation:string,error:unknown) {
  const info=error&&typeof error==="object"?error as {code?:unknown;message?:unknown;status?:unknown}:null;
  const message=String(info?.message??"Unknown failure").replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\\.[A-Z]{2,}/gi,"[e-mail]").replace(/re_[A-Za-z0-9_-]{10,}/g,"[chave]").slice(0,250);
  console.error("[notifications] "+operation,String(info?.code??info?.status??""),message);
}

function normalizeManualNotice(input:ManualNoticeInput):ManualNoticeInput {
  if(!input||typeof input.subject!=="string"||typeof input.message!=="string"||!manualAudiences.has(input.audience)) {
    throw new Error("Selecione um público e preencha o aviso.");
  }
  const subject=input.subject.trim(),message=input.message.trim();
  if(!subject||subject.length>150||/[\r\n]/.test(subject)||!message||message.length>3000) {
    throw new Error("Informe um assunto de até 150 caracteres e uma mensagem de até 3.000 caracteres.");
  }
  return {audience:input.audience,subject,message};
}

async function getManualRecipients(audience:string,adminId:string) {
  const db=createSupabaseAdminClient();
  const {data:pref,error:prefError}=await db.from("notification_preferences").select("email_enabled").eq("notification_type","admin_announcement").maybeSingle();
  if(prefError) throw prefError;
  if(!pref?.email_enabled) throw new Error("Ative o canal E-mail de Avisos administrativos em Preferências de envio.");
  if(!process.env.RESEND_API_KEY) throw new Error("O Resend ainda não está configurado.");
  const profiles=new Set<string>();
  const pageSize=500;
  for(let offset=0;;offset+=pageSize) {
    let query=db.from("profiles").select("id").order("id").range(offset,offset+pageSize-1);
    if(audience==="students") query=query.eq("role","student");
    else if(audience==="accounts") query=query.eq("role","account");
    else if(audience==="team") query=query.not("role","in",'("student","account")');
    else if(audience==="me") query=query.eq("id",adminId);
    const {data,error}=await query;
    if(error) throw error;
    for(const item of data||[]) profiles.add(item.id);
    if(!data||data.length<pageSize) break;
  }
  if(!profiles.size) return [];
  if(audience==="me") {
    const {data,error}=await db.auth.admin.getUserById(adminId);
    if(error) throw error;
    return data.user?.email&&data.user.email_confirmed_at?[adminId]:[];
  }
  // Only registered profiles with a verified email; never expose addresses or
  // put multiple recipients in a common To/CC field.
  const emails=new Map<string,string>();
  for(let page=1;;page++) {
    const {data,error}=await db.auth.admin.listUsers({page,perPage:pageSize});
    if(error) throw error;
    for(const authUser of data.users) {
      if(!profiles.has(authUser.id)||!authUser.email||!authUser.email_confirmed_at) continue;
      const email=authUser.email.trim().toLowerCase();
      const previous=emails.get(email);
      if(email&&(!previous||authUser.id<previous)) emails.set(email,authUser.id);
    }
    if(emails.size>MANUAL_LIMIT) throw new Error("Este disparo excede 1.000 destinatários. Escolha um público menor.");
    if(data.users.length<pageSize) break;
  }
  return [...emails.values()].sort();
}

function recipientDigest(ids:string[]) {
  return createHash("sha256").update(JSON.stringify(ids)).digest("hex");
}
function manualSignature(adminId:string,input:ManualNoticeInput,nonce:string,expiry:string,digest:string) {
  const key=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(!key) throw new Error("Serviço de envio indisponível.");
  return createHmac("sha256",key).update(JSON.stringify(["manual-notice-v1",adminId,input,nonce,expiry,digest])).digest("hex");
}
export async function prepareManualAnnouncement(raw:ManualNoticeInput):Promise<ManualNoticeResult> {
  const {user}=await requireNotificationAdmin();
  try {
    const input=normalizeManualNotice(raw);
    const ids=await getManualRecipients(input.audience,user.id);
    if(!ids.length) return noticeError("Nenhum destinatário com e-mail confirmado nesse público.");
    const nonce=randomUUID(),expiry=String(Date.now()+15*60_000),digest=recipientDigest(ids);
    const signature=manualSignature(user.id,input,nonce,expiry,digest);
    return {ok:true,count:ids.length,token:[nonce,expiry,digest,signature].join(".")};
  }catch(error) {
    logManualError("Manual preview",error);
    return noticeError(error instanceof Error?error.message:"Não foi possível consultar os destinatários. Tente novamente.");
  }
}

export async function sendManualAnnouncement(raw:ManualNoticeInput,token:string,confirmedCount:number):Promise<ManualSendResult> {
  const {user}=await requireNotificationAdmin();
  try {
    const input=normalizeManualNotice(raw);
    if(typeof token!=="string"||!Number.isInteger(confirmedCount)||confirmedCount<1||confirmedCount>MANUAL_LIMIT) return noticeError("Revise e confirme os destinatários antes do envio.");
    const [nonce,expiry,digest,signature,...extra]=token.split(".");
    if(extra.length||!nonce||!expiry||!digest||!signature||!/^([a-f0-9]{8}-)([a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(nonce)||!/^\d{13}$/.test(expiry)||!(/^[a-f0-9]{64}$/.test(digest)&&/^[a-f0-9]{64}$/.test(signature))||Number(expiry)<Date.now()) return noticeError("A confirmação expirou. Revise o aviso novamente.");
    const expected=manualSignature(user.id,input,nonce,expiry,digest);
    if(!timingSafeEqual(Buffer.from(signature,"hex"),Buffer.from(expected,"hex"))) return noticeError("O aviso mudou. Revise e confirme novamente.");
    const db=createSupabaseAdminClient();
    const eventKey="manual:"+nonce;
    const {data:existingRows,error:existingError}=await db.from("user_notifications").select("user_id").eq("event_key",eventKey).limit(MANUAL_LIMIT);
    if(existingError) throw existingError;
    const existing=new Set<string>((existingRows||[]).map(row=>String(row.user_id)));
    if(existing.size===confirmedCount) {
      // A previous confirmation may have registered all rows but lost its response.
      // The queue claims rows atomically, so scheduling again cannot duplicate email.
      after(async()=>{try{await processNotificationQueue(eventKey,60);}catch(error){console.error("[notifications] Manual delivery",error);}});
      return {ok:true,count:existing.size};
    }
    const ids=await getManualRecipients(input.audience,user.id);
    if(ids.length!==confirmedCount||recipientDigest(ids)!==digest||[...existing].some(id=>!ids.includes(id))) {
      return noticeError("Os destinatários mudaram. Revise o público novamente e, se houver registros, confira o histórico antes de reenviar.");
    }
    // The service role has SELECT/limited UPDATE, but deliberately lacks INSERT.
    // Register through the existing SECURITY DEFINER RPC, which owns the insert
    // and handles duplicate event/user pairs safely. Respect channel preferences.
    const remaining=ids.filter(id=>!existing.has(id));
    const expires_at=new Date(Date.now()+7*24*60*60*1000).toISOString();
    const stop=Date.now()+30_000;
    let registered=existing.size;
    let registrationError=false;
    for(let offset=0;offset<remaining.length;offset+=12){
      if(Date.now()>=stop) break;
      const results=await Promise.allSettled(remaining.slice(offset,offset+12).map(async target_user=>{
        const {data,error}=await db.rpc("enqueue_notification",{target_user,target_event:eventKey,kind:"admin_announcement",notice_title:input.subject,notice_body:input.message,notice_href:"/",expires_at});
        if(error) throw error;
        if(!data) throw new Error("A fila não retornou um registro.");
        return data;
      }));
      for(const result of results){
        if(result.status==="fulfilled") registered++;
        else{
          registrationError=true;
          logManualError("Manual queue registration",result.reason);
        }
      }
      // Stop on a database rejection rather than issuing hundreds of failing requests.
      if(registrationError) break;
    }
    if(registered===ids.length){
      try {
        after(async()=>{try{await processNotificationQueue(eventKey,60);}catch(error){console.error("[notifications] Manual delivery",error);}});
        revalidatePath(NOTICE_PATH);
      }catch(error){logManualError("Manual post-queue scheduling",error);}
      return {ok:true,count:registered};
    }
    revalidatePath(NOTICE_PATH);
    if(registered>0){
      return noticeError(registered+" de "+ids.length+" destinatários foram registrados. Use Confirmar e enviar novamente nesta mesma revisão para continuar sem duplicar os envios.");
    }
    return noticeError("A fila não registrou o aviso. Confira o histórico e tente novamente nesta mesma revisão.");
  }catch(error){
    logManualError("Manual announcement",error);
    return noticeError(error instanceof Error?error.message:"Não foi possível registrar o aviso. Confira o histórico antes de tentar novamente.");
  }
}

export async function processAnnouncementPending(formData:FormData) {
  const {supabase}=await requireNotificationAdmin();
  const id=String(formData.get("anchor_id")||"");
  if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id)) redirect(NOTICE_PATH+"?result=error");
  const {data,error}=await supabase.from("user_notifications").select("event_key,notification_type").eq("id",id).maybeSingle();
  if(error||!data?.event_key?.startsWith("manual:")||data.notification_type!=="admin_announcement") redirect(NOTICE_PATH+"?result=error");
  const eventKey=data.event_key;
  after(async()=>{try{await processNotificationQueue(eventKey,60);}catch(error){console.error("[notifications] Manual queue flush",error);}});
  redirect(NOTICE_PATH+"?result=queued");
}
