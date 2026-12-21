import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

const value=(key:string)=>process.env[key]?.trim()||"";
export function whatsappConfig(){
  const token=value("WHATSAPP_ACCESS_TOKEN"),secret=value("WHATSAPP_APP_SECRET"),verify=value("WHATSAPP_VERIFY_TOKEN");
  const phoneId=value("WHATSAPP_PHONE_NUMBER_ID"),waba=value("WHATSAPP_WABA_ID");
  const version=value("WHATSAPP_API_VERSION")||"v27.0";
  const template=value("WHATSAPP_REOPEN_TEMPLATE_NAME"),language=value("WHATSAPP_REOPEN_TEMPLATE_LANGUAGE")||"pt_BR";
  const flags={accessToken:!!token,appSecret:!!secret,verifyToken:verify.length>=16,phoneId:/^[0-9]{5,30}$/.test(phoneId),waba:/^[0-9]{5,30}$/.test(waba),version:/^v[0-9]{1,3}\.0$/.test(version),database:!!value("SUPABASE_SERVICE_ROLE_KEY")};
  const ready=Object.values(flags).every(Boolean);
  return {token,secret,verify,phoneId,waba,version,template:/^[a-z0-9_]{1,512}$/.test(template)&&/^[a-z]{2,3}(?:_[A-Z]{2})?$/.test(language)?template:"",language,flags,ready};
}
export function safeEqual(a:string,b:string){const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y);}
export function validWebhookSignature(bytes:Buffer,signature:string|null,secret:string){
  if(!secret||!signature||!/^sha256=[a-f0-9]{64}$/i.test(signature))return false;
  const expected="sha256="+createHmac("sha256",secret).update(bytes).digest("hex");
  return safeEqual(signature.toLowerCase(),expected);
}
export class WhatsAppApiError extends Error {
  constructor(public code:string,public uncertain=false){super("WhatsApp API: "+code);}
}
export async function graphRequest(path:string,init:RequestInit={}){
  const config=whatsappConfig();
  if(!config.ready)throw new WhatsAppApiError("not_configured");
  let response:Response;
  try{
    response=await fetch("https://graph.facebook.com/"+config.version+"/"+path,{...init,headers:{Authorization:"Bearer "+config.token,...init.headers},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(15000)});
  }catch{throw new WhatsAppApiError("network",true);}
  let data:Record<string,unknown>={};
  try{data=await response.json();}catch{throw new WhatsAppApiError("invalid_response",true);}
  if(!response.ok || data.error){
    const error=data.error as {code?:number;error_subcode?:number}|undefined;
    throw new WhatsAppApiError(String(error?.code||response.status)+(error?.error_subcode?"/"+error.error_subcode:""),response.status>=500);
  }
  return data;
}
export async function sendWhatsApp(to:string,entryId:string,message:Record<string,unknown>){
  const c=whatsappConfig();
  const data=await graphRequest(c.phoneId+"/messages",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({messaging_product:"whatsapp",recipient_type:"individual",to,biz_opaque_callback_data:entryId,...message})});
  const id=(data.messages as {id?:string}[]|undefined)?.[0]?.id;
  if(!id||typeof id!=="string"||id.length>256)throw new WhatsAppApiError("missing_message_id",true);
  return id;
}
export async function uploadWhatsAppMedia(file:File){
  const c=whatsappConfig(),body=new FormData();
  body.set("messaging_product","whatsapp");body.set("type",file.type);body.set("file",file,file.name);
  const data=await graphRequest(c.phoneId+"/media",{method:"POST",body});
  if(typeof data.id!=="string"||!/^[0-9]{5,40}$/.test(data.id))throw new WhatsAppApiError("missing_media_id");
  return data.id;
}
