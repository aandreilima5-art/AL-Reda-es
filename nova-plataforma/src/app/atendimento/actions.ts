"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireSupportActor } from "@/lib/support/server";
import { normalizeBrazilianPhone } from "@/lib/support/shared";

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
  revalidatePath("/","layout");
  done("/admin/atendimento",{view:"settings"},error);
}
export async function setSupportAgent(f:FormData) {
  const {db,admin}=await requireSupportActor();if(!admin)redirect("/");
  const target=field(f,"profile");if(!validId(target))redirect("/admin/atendimento?view=settings");
  const {error}=await db.rpc("support_set_agent",{target_profile:target,target_department:field(f,"department"),enabled:field(f,"enabled")==="true"});
  done("/admin/atendimento",{view:"settings"},error);
}
