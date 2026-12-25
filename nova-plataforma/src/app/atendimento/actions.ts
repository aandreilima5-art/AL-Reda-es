"use server";
import { revalidatePath, revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
import { requireSupportActor } from "@/lib/support/server";
import { normalizeBrazilianPhone } from "@/lib/support/shared";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { graphRequest,sendWhatsApp,uploadWhatsAppMedia,WhatsAppApiError,whatsappConfig } from "@/lib/support/whatsapp";

const field=(f:FormData,k:string)=>String(f.get(k)||"").trim();
function pathFor(f:FormData,admin:boolean,staff:boolean) {
  const requested=field(f,"return_to");
  if(requested==="/admin/atendimento"&&admin)return requested;
  if(requested==="/atendimento/equipe"&&(staff||admin))return requested;
  return "/atendimento";
}
const validId=(value:string)=>/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);
function done(path:string,params:Record<string,string>,error?:{message:string;code?:string}|null):never {
  revalidatePath("/atendimento");revalidatePath("/atendimento/equipe");revalidatePath("/admin/atendimento");
  const query=new URLSearchParams(params);
  if(error){console.error("[support]",error.code||"",error.message);query.set("error",error.code==="P0001"?error.message.slice(0,180):"Não foi possível concluir a operação. Confira a configuração e tente novamente.");}
  else query.set("saved","1");
  redirect(path+"?"+query.toString());
}
export async function createSupportTicket(f:FormData) {
  const {db,admin,sectors}=await requireSupportActor();
  const path=pathFor(f,admin,sectors.length>0),source=path==="/atendimento"?"platform":"whatsapp";
  const {data,error}=await db.rpc("support_create_ticket",{target_department:field(f,"department"),target_title:field(f,"title"),target_body:field(f,"body"),
    target_source:source,target_contact_name:source==="whatsapp"?field(f,"contact_name"):null,
    target_contact_phone:source==="whatsapp"?normalizeBrazilianPhone(field(f,"contact_phone")):null});
  done(path,data?{ticket:String(data)}:{},error);
}
export async function updateSupportTicket(f:FormData) {
  const {db,admin,sectors,user}=await requireSupportActor();
  const path=pathFor(f,admin,sectors.length>0),ticket=field(f,"ticket");
  if(path==="/atendimento"||!validId(ticket)) redirect(path);
  const assignee=admin?field(f,"assignee"):field(f,"assignment")==="release"?"":user.id;
  const {error}=await db.rpc("support_update_ticket",{target_ticket:ticket,target_department:field(f,"department"),
    target_assignee:assignee||null,target_status:!admin&&field(f,"assignment")==="release"?"open":field(f,"status")});
  done(path,{ticket},error);
}
export async function addSupportEntry(f:FormData) {
  const {db,admin,sectors}=await requireSupportActor();
  const path=pathFor(f,admin,sectors.length>0),ticket=field(f,"ticket");
  if(!validId(ticket))redirect(path);
  const kind=path==="/atendimento"?"request":field(f,"kind");
  const {error}=await db.rpc("support_add_entry",{target_ticket:ticket,target_kind:kind,target_body:field(f,"body")});
  done(path,{ticket},error);
}
export async function saveSupportSettings(f:FormData) {
  const {db,admin}=await requireSupportActor();if(!admin)redirect("/");
  const {error}=await db.rpc("support_save_settings",{target_number:normalizeBrazilianPhone(field(f,"number")),target_hours:field(f,"hours")});
  if(!error)revalidateTag("public-support-settings");
  revalidatePath("/","layout");
  done("/admin/atendimento",{view:"settings"},error);
}
export async function setSupportAgent(f:FormData) {
  const {db,admin}=await requireSupportActor();if(!admin)redirect("/");
  const target=field(f,"profile");if(!validId(target))redirect("/admin/atendimento?view=settings");
  const {error}=await db.rpc("support_set_agent",{target_profile:target,target_department:field(f,"department"),enabled:field(f,"enabled")==="true"});
  done("/admin/atendimento",{view:"settings"},error);
}

export async function sendSupportWhatsApp(f:FormData) {
  const {admin,sectors,user}=await requireSupportActor();
  const path=pathFor(f,admin,sectors.length>0),ticket=field(f,"ticket"),requestId=field(f,"request_id");
  if(path==="/atendimento"||!validId(ticket)||!validId(requestId))redirect(path);
  const c=whatsappConfig();
  const fail=(message:string):never=>done(path,{ticket},{message,code:"P0001"});
  if(!c.ready)fail("A conexão com a Meta ainda não está configurada.");
  const mode=field(f,"mode"),template=mode==="template";
  if(!["text","media","template"].includes(mode))fail("Tipo de mensagem inválido.");
  if(template&&(!c.template||field(f,"opt_in")!=="yes"))fail("Confirme o consentimento e configure um modelo aprovado na Meta.");
  const text=field(f,"body"),file=f.get("attachment");
  const isFile=file instanceof File && file.size>0;
  if(mode==="media"&&(!isFile||file.size>3_000_000||!["image/jpeg","image/png","application/pdf"].includes(file.type)||text.length>1024))fail("Selecione JPG, PNG ou PDF de até 3 MB. Legenda: até 1024 caracteres.");
  if(mode==="text"&&(!text||text.length>4096))fail("Informe uma mensagem de até 4096 caracteres.");
  const db=createSupabaseAdminClient();
  const label=template?"[Modelo aprovado: "+c.template+"]":mode==="media"?"[Anexo: "+(isFile?file.name.slice(0,160):"Arquivo")+"]"+(text?" "+text:""):text;
  const {data,error}=await db.rpc("support_whatsapp_prepare_send",{target_actor:user.id,target_ticket:ticket,target_phone_id:c.phoneId,target_request:requestId,target_body:label,target_template:template});
  if(error||!data?.[0])done(path,{ticket},error||{message:"Não foi possível reservar o envio."});
  const entryId=String(data![0].entry_id),to=String(data![0].contact);
  let mediaId:string|null=null,mediaType:string|null=null,filename:string|null=null,wamid:string|null=null,state="accepted",code:string|null=null;
  let sending=false;
  try{
    let message:Record<string,unknown>;
    if(template)message={type:"template",template:{name:c.template,language:{code:c.language}}};
    else if(mode==="media"&&isFile){
      mediaId=await uploadWhatsAppMedia(file);mediaType=file.type;filename=file.name.slice(0,180);
      const kind=file.type==="application/pdf"?"document":"image";
      message={type:kind,[kind]:{id:mediaId,...(text?{caption:text}:{}),...(kind==="document"?{filename}: {})}};
    }else message={type:"text",text:{body:text,preview_url:false}};
    sending=true;
    wamid=await sendWhatsApp(to,entryId,message);
  }catch(e){
    const err=e instanceof WhatsAppApiError?e:new WhatsAppApiError("unexpected",true);
    code=err.code;state=sending&&err.uncertain?"unknown":"failed";
  }
  const result=await db.rpc("support_whatsapp_update_delivery",{target_phone_id:c.phoneId,target_entry:entryId,target_message_id:wamid,target_status:state,target_at:new Date().toISOString(),target_error:code,target_media_id:mediaId,target_media_type:mediaType,target_filename:filename});
  if(result.error||result.data!==true)fail("Envio reservado, mas não foi possível atualizar seu status. Consulte o histórico antes de tentar novamente.");
  if(state==="unknown")fail("A Meta não confirmou o envio. Confira o histórico e o status antes de reenviar para evitar duplicidade.");
  if(state==="failed")fail("A Meta recusou o envio ("+(code||"erro") + "). Confira a configuração e a janela de atendimento.");
  done(path,{ticket});
}

export async function testWhatsAppConnection() {
  const {admin}=await requireSupportActor();if(!admin)redirect("/");
  const c=whatsappConfig();
  const path="/admin/atendimento";
  if(!c.ready)done(path,{view:"settings"},{message:"Preencha todas as variáveis da integração na Vercel.",code:"P0001"});
  let info:string;
  try{
    const data=await graphRequest(c.phoneId+"?fields=id,display_phone_number,verified_name");
    const display=typeof data.display_phone_number==="string"?data.display_phone_number.replace(/[^0-9+() -]/g,"").slice(0,40):"";
    const wabaData=await graphRequest(c.waba+"/phone_numbers?fields=id&limit=100");
    const numbers=Array.isArray(wabaData.data)?wabaData.data:[];
    if(!numbers.some(n=>n&&typeof n==="object"&&"id" in n&&n.id===c.phoneId))throw new WhatsAppApiError("phone_not_in_waba");
    info=display||"Número validado";
  }catch(e){
    const code=e instanceof WhatsAppApiError?e.code:"unknown";
    done(path,{view:"settings"},{message:"Não foi possível validar o número na Meta ("+code+"). Confira token, Phone Number ID, WABA ID e permissões.",code:"P0001"});
  }
  done(path,{view:"settings",wa_test:info!});
}

export async function subscribeWhatsAppAccount() {
  const {admin}=await requireSupportActor();if(!admin)redirect("/");
  const c=whatsappConfig(),path="/admin/atendimento";
  if(!c.ready)done(path,{view:"settings"},{message:"Configure primeiro as variáveis da Meta na Vercel.",code:"P0001"});
  try{
    // The operator must first verify the public callback and select the messages field in Meta.
    const result=await graphRequest(c.waba+"/subscribed_apps",{method:"POST"});
    if(result.success!==true)throw new WhatsAppApiError("subscription_not_confirmed");
  }catch(e){
    const code=e instanceof WhatsAppApiError?e.code:"unknown";
    done(path,{view:"settings"},{message:"A Meta não confirmou a inscrição ("+code+"). Verifique a configuração do webhook e as permissões do aplicativo.",code:"P0001"});
  }
  done(path,{view:"settings",wa_subscribed:"1"});
}
