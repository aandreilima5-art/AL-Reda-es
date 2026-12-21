import { NextRequest,NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { parseWhatsAppEvents } from "@/lib/support/whatsapp-events";
import { safeEqual,validWebhookSignature,whatsappConfig } from "@/lib/support/whatsapp";
export const runtime="nodejs";
export const dynamic="force-dynamic";

export async function GET(request:NextRequest){
  const c=whatsappConfig(),q=request.nextUrl.searchParams;
  if(!c.flags.verifyToken)return new Response("Not configured",{status:503});
  const challenge=q.get("hub.challenge");
  if(q.get("hub.mode")!=="subscribe"||!challenge||!safeEqual(q.get("hub.verify_token")||"",c.verify))return new Response("Forbidden",{status:403});
  return new Response(challenge,{status:200,headers:{"Content-Type":"text/plain","Cache-Control":"no-store"}});
}

export async function POST(request:NextRequest){
  const c=whatsappConfig();
  if(!c.ready)return NextResponse.json({error:"Not configured"},{status:503});
  if(Number(request.headers.get("content-length")||0)>2_000_000)return new Response("Payload too large",{status:413});
  const raw=Buffer.from(await request.arrayBuffer());
  if(raw.length>2_000_000)return new Response("Payload too large",{status:413});
  if(!validWebhookSignature(raw,request.headers.get("x-hub-signature-256"),c.secret))return new Response("Unauthorized",{status:401});
  let payload:unknown;try{payload=JSON.parse(raw.toString("utf8"));}catch{return new Response("Invalid JSON",{status:400});}
  const events=parseWhatsAppEvents(payload,c.waba,c.phoneId);
  if(!events.matched)return NextResponse.json({received:true});
  try{
    const db=createSupabaseAdminClient();
    for(const m of events.inbound){
      const {error}=await db.rpc("support_whatsapp_ingest",{target_phone_id:m.phoneId,target_contact:m.contact,target_name:m.name,target_department:m.department,target_message_id:m.messageId,target_body:m.body,target_sent_at:m.at,target_media_id:m.mediaId,target_media_type:m.mediaType,target_filename:m.filename,target_echo:m.echo});
      if(error)throw error;
    }
    for(const s of events.deliveries){
      const {error}=await db.rpc("support_whatsapp_update_delivery",{target_phone_id:s.phoneId,target_entry:s.entryId,target_message_id:s.messageId,target_status:s.status,target_at:s.at,target_error:s.errorCode,target_media_id:null,target_media_type:null,target_filename:null});
      if(error)throw error;
    }
    const now=new Date().toISOString();
    const {error}=await db.from("support_whatsapp_activity").update({last_webhook_at:now,...(events.inbound.length?{last_message_at:now}:{}),...(events.deliveries.length?{last_status_at:now}:{})}).eq("singleton",true);
    if(error)throw error;
    return NextResponse.json({received:true});
  }catch(error){console.error("[WhatsApp webhook] persistence error",typeof error==="object"&&error!==null&&"code" in error?String(error.code):"unknown");return NextResponse.json({error:"Persistence failed"},{status:500});}
}
