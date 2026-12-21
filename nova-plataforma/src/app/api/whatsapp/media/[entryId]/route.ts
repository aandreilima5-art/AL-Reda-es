import { createSupabaseServerClient } from "@/lib/supabase/server";
import { graphRequest, whatsappConfig } from "@/lib/support/whatsapp";
export const runtime="nodejs";
export const dynamic="force-dynamic";

export async function GET(_request:Request,{params}:{params:Promise<{entryId:string}>}){
  const {entryId}=await params;
  if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(entryId))return new Response("Not found",{status:404});
  const db=await createSupabaseServerClient();
  const {data:{user}}=await db.auth.getUser();if(!user)return new Response("Unauthorized",{status:401});
  // The authenticated client enforces the same RLS as the conversation, not a public signed URL.
  const {data:entry}=await db.from("support_ticket_entries").select("ticket_id,whatsapp_media_id,whatsapp_media_filename").eq("id",entryId).maybeSingle();
  if(!entry||!/^[0-9]{5,40}$/.test(entry.whatsapp_media_id||""))return new Response("Not found",{status:404});
  const {data:ticket}=await db.from("support_tickets").select("source,whatsapp_phone_number_id").eq("id",entry.ticket_id).maybeSingle();
  const c=whatsappConfig();
  if(!ticket||ticket.source!=="whatsapp"||ticket.whatsapp_phone_number_id!==c.phoneId||!c.ready)return new Response("Not found",{status:404});
  try{
    const data=await graphRequest(entry.whatsapp_media_id+"?phone_number_id="+c.phoneId);
    if(typeof data.url!=="string")throw new Error("missing_url");
    const url=new URL(data.url);
    if(url.protocol!=="https:"||url.hostname!=="lookaside.fbsbx.com"||url.port||url.username||url.password)throw new Error("invalid_media_url");
    if(Number(data.file_size||0)>25_000_000)return new Response("Arquivo excede o tamanho permitido.",{status:413});
    const file=await fetch(url,{headers:{Authorization:"Bearer "+c.token},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(20000)});
    if(!file.ok||!file.body)throw new Error("media_unavailable");
    if(Number(file.headers.get("content-length")||0)>25_000_000)return new Response("Arquivo excede o tamanho permitido.",{status:413});
    const filename=String(entry.whatsapp_media_filename||"anexo-whatsapp").replace(/[\r\n/\\"]/g,"_").slice(0,120);
    let bytes=0;const stream=file.body.pipeThrough(new TransformStream<Uint8Array,Uint8Array>({transform(chunk,controller){bytes+=chunk.length;if(bytes>25_000_000){controller.error(new Error("media_size"));return;}controller.enqueue(chunk);}}));
    return new Response(stream,{headers:{"Content-Type":"application/octet-stream","Content-Disposition":"attachment; filename*=UTF-8''"+encodeURIComponent(filename).replace(/'/g,"%27"),"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
  }catch{return new Response("Anexo indisponível ou expirado na Meta.",{status:404});}
}
