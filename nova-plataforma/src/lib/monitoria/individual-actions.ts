"use server";
import { createSupabaseServerClient,getRequestUser } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
const studentPath="/student/monitoria-individual";
const monitorPath="/monitoria-interativa/individual";
const adminPath="/admin/monitores/configuracao";
const val=(fd:FormData,key:string)=>String(fd.get(key)||"").trim();
async function client(){
 const s=await createSupabaseServerClient(); if(!await getRequestUser())redirect("/login");return s;
}
function finish(path:string,error?:string){
 for(const p of [studentPath,monitorPath,adminPath,"/student/planos-creditos","/admin/creditos","/student/monitoria-interativa"])revalidatePath(p);
 redirect(path+(error?"?erro="+encodeURIComponent(error.slice(0,250)):"?ok=1"));
}
export async function createIndividualSlots(fd:FormData){
 const s=await client(),raw=val(fd,"start");
 if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(raw))finish(monitorPath,"Data inválida.");
 const start=new Date(raw+":00-03:00");
 if(!Number.isFinite(start.valueOf()))finish(monitorPath,"Data inválida.");
 const r=await s.rpc("create_individual_monitoring_slots",{p_subject:val(fd,"subject_id"),p_start:start.toISOString(),p_weeks:Number(val(fd,"weeks")),p_meeting:val(fd,"meeting")});finish(monitorPath,r.error?.message);
}
export async function bookIndividual(fd:FormData){
 const s=await client();const r=await s.rpc("book_individual_monitoring",{p_slot:val(fd,"slot"),p_topic:val(fd,"topic"),p_message:val(fd,"message")});finish(studentPath,r.error?.message);
}
export async function cancelIndividualStudent(fd:FormData){const s=await client();const r=await s.rpc("cancel_individual_monitoring",{p_slot:val(fd,"slot")});finish(studentPath,r.error?.message)}
export async function cancelIndividualMonitor(fd:FormData){const s=await client();const r=await s.rpc("cancel_individual_monitoring",{p_slot:val(fd,"slot")});finish(monitorPath,r.error?.message)}
export async function completeIndividual(fd:FormData){
 const s=await client();const audio=val(fd,"audio");
 if(audio){try{const u=new URL(audio);if(u.protocol!=="https:"||u.username||u.password)throw new Error()}catch{finish(monitorPath,"Use um link HTTPS de áudio válido.")}}
 let path:string|null=null;
 const file=fd.get("audio_file");
 if(file instanceof File&&file.size>0){
  if(file.size>10*1024*1024||!["audio/mpeg","audio/mp4","audio/webm","audio/ogg","audio/wav","audio/x-wav","audio/aac","audio/x-m4a"].includes(file.type))finish(monitorPath,"Áudio inválido ou acima de 10 MB.");
  const slot=val(fd,"slot");if(!/^[0-9a-f-]{36}$/i.test(slot))finish(monitorPath,"Atendimento inválido.");
  path=slot+"/"+crypto.randomUUID()+"."+({ "audio/mpeg":"mp3","audio/mp4":"m4a","audio/webm":"webm","audio/ogg":"ogg","audio/wav":"wav","audio/x-wav":"wav","audio/aac":"aac","audio/x-m4a":"m4a"} as Record<string,string>)[file.type];
  const uploaded=await s.storage.from("individual-monitoring-audio").upload(path,file,{contentType:file.type});if(uploaded.error)finish(monitorPath,uploaded.error.message);
 }
 const r=await s.rpc("complete_individual_monitoring",{p_slot:val(fd,"slot"),p_outcome:val(fd,"outcome"),p_feedback:val(fd,"feedback"),p_audio:audio||null,p_audio_path:path});if(r.error&&path)await s.storage.from("individual-monitoring-audio").remove([path]);finish(monitorPath,r.error?.message)
}
export async function saveMonitoringSettings(fd:FormData){
 const s=await client(),user=await getRequestUser();if(!user)redirect("/login");
 const {data:p}=await s.from("profiles").select("role").eq("id",user.id).single();if(p?.role!=="admin")redirect("/");
 const nullable=(key:string)=>val(fd,key)===""?null:Number(val(fd,key));
 const r=await s.from("monitoring_service_settings").update({interactive_requires_credit:fd.get("requires_credit")==="on",interactive_weekly_limit:nullable("weekly_limit"),interactive_pending_limit:nullable("pending_limit"),individual_cancel_hours:Number(val(fd,"cancel_hours")),individual_daily_limit:Number(val(fd,"daily_limit")),individual_default_pay:Number(val(fd,"pay"))}).eq("singleton",true).select("singleton").single();finish(adminPath,r.error?.message)
}
