"use server";
import {scheduleProfessionalNotificationDelivery} from "@/lib/notifications/delivery";

import {getPartnerMember} from "@/lib/partnerships/server";
import {randomUUID} from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const validId=(value:string)=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
async function student(){
 const supabase=await createSupabaseServerClient();
 const {data:{user}}=await supabase.auth.getUser();
 if(!user)redirect("/login");
 const {data:profile}=await supabase.from("profiles").select("role").eq("id",user.id).single();
 if(profile?.role!=="student")redirect("/");
 return {supabase,user};
}
async function uploadPdf(supabase:Awaited<ReturnType<typeof createSupabaseServerClient>>,studentId:string,value:FormDataEntryValue|null,optional:boolean){
 if(!(value instanceof File)||value.size===0){
  if(optional)return null;
  throw new Error("Envie um arquivo PDF.");
 }
 if(value.size<5||value.size>4*1024*1024||!(value.type==="application/pdf"||(value.type===""&&/\.pdf$/i.test(value.name))))
  throw new Error("Envie a redação em PDF de até 4 MB.");
 if(new TextDecoder().decode(await value.slice(0,5).arrayBuffer())!=="%PDF-")throw new Error("O arquivo não é um PDF válido.");
 const path=studentId+"/"+randomUUID()+".pdf";
 const {error}=await supabase.storage.from("monitoring-essays").upload(path,value,{contentType:"application/pdf",upsert:false});
 if(error)throw new Error("Não foi possível enviar a redação. Tente novamente.");
 return path;
}

export async function bookMonitoringSlot(_previous:{error?:string},formData:FormData):Promise<{error?:string}>{
 const slotId=String(formData.get("slot_id")||"").trim();
 const kind=String(formData.get("kind")||"");
 const topic=String(formData.get("topic")||"").trim();
 const goal=String(formData.get("goal")||"").trim();
 const rubric=kind==="correction"?String(formData.get("preferred_rubric_id")||"").trim():"";
 if(!validId(slotId)||!["conversation","correction"].includes(kind)||!topic||topic.length>300||goal.length>2000||(rubric&&!validId(rubric)))
  return {error:"Escolha um horário, o tipo de monitoria e informe o tema."};
 const {supabase,user}=await student();
 let path:string|null=null;
 try{path=await uploadPdf(supabase,user.id,formData.get("essay_pdf"),true);}
 catch(e){return {error:e instanceof Error?e.message:"Não foi possível anexar o PDF."};}
 const {error}=await supabase.rpc("book_monitoring_slot_with_intake",{target_slot_id:slotId,target_pdf_path:path,target_topic:topic,target_kind:kind,target_goal:goal,target_rubric:rubric||null});
 if(error){
  if(path)await supabase.storage.from("monitoring-essays").remove([path]);
  return {error:/Horário indisponível/.test(error.message)?"Este horário não está mais disponível. Escolha outro horário.":/Crédito de correção de redação insuficiente/.test(error.message)?"Você precisa de um crédito de correção de redação para agendar.":/insuficiente/.test(error.message)?"Você não tem crédito ou limite suficiente para agendar.":/Modelo de correção/.test(error.message)?"O modelo selecionado não está disponível. Escolha outro ou não informe.":"Não foi possível concluir o agendamento. Tente novamente."};
 }
 scheduleProfessionalNotificationDelivery();
 revalidatePath("/student/monitoria");
 revalidatePath("/student");
 revalidatePath("/student/planos-creditos");
 revalidatePath("/student/historico");
 revalidatePath("/student/calendario");
 revalidatePath("/corrector/monitoria");
 const partner=await getPartnerMember(user.id);
 revalidatePath("/parceria","layout");
 redirect((partner?"/parceria/monitoria":"/student/monitoria")+"?booked=1#minhas-monitorias");
}

export async function updateMonitoringPdf(_previous:{error?:string;success?:boolean},formData:FormData):Promise<{error?:string;success?:boolean}>{
 const slotId=String(formData.get("slot_id")||"").trim();
 if(!validId(slotId))return {error:"Agendamento inválido."};
 const {supabase,user}=await student();
 let path:string|null=null;
 try{path=await uploadPdf(supabase,user.id,formData.get("essay_pdf"),false);}
 catch(e){return {error:e instanceof Error?e.message:"Não foi possível anexar o PDF."};}
 const {data:previousPath,error}=await supabase.rpc("student_update_monitoring_pdf",{target_slot_id:slotId,target_pdf_path:path});
 if(error){
  if(path)await supabase.storage.from("monitoring-essays").remove([path]);
  return {error:/prazo/.test(error.message)?"O prazo para alterar o PDF desse atendimento terminou.":"Não foi possível atualizar o PDF."};
 }
 scheduleProfessionalNotificationDelivery();
 if(previousPath&&previousPath!==path)await supabase.storage.from("monitoring-essays").remove([previousPath]);
 revalidatePath("/student/monitoria");
 revalidatePath("/corrector/monitoria");
 return {success:true};
}

