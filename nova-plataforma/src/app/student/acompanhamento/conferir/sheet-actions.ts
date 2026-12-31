"use server";
import {randomUUID} from "crypto";
import {revalidatePath} from "next/cache";
import {createSupabaseServerClient,getRequestUser} from "@/lib/supabase/server";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
import {getRequestRoleProfile} from "@/lib/workspace-context";
const bucket="simulado-acompanhamento";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const extensions:Record<string,string>={"application/pdf":"pdf","image/jpeg":"jpg","image/png":"png","image/webp":"webp"};
function refresh(){
 revalidatePath("/student/acompanhamento/conferir");
 revalidatePath("/student/acompanhamento");
 revalidatePath("/acompanhamento-monitor");
 revalidatePath("/acompanhamento-monitor/conferencias");
 revalidatePath("/profissional/aluno/[id]","page");
}
function errorMessage(e:unknown){return e instanceof Error?e.message:"Não foi possível concluir. Tente novamente.";}
async function session(monitor=false){
 const user=await getRequestUser();if(!user)throw Error("Faça login.");
 if(monitor){
  const s=await createSupabaseServerClient();const {data,error}=await s.rpc("can_manage_simulado_exams");
  if(error||data!==true)throw Error("Acesso exclusivo ao monitor de simulados.");
 }else if((await getRequestRoleProfile(user.id))?.role!=="student")throw Error("Ação exclusiva dos alunos.");
 return {user,admin:createSupabaseAdminClient()};
}
export async function sendSheetToMonitor(fd:FormData):Promise<{success:true}|{error:string}>{
 try{
  const {user,admin}=await session();
  const examId=String(fd.get("exam_id")||"");if(!uuid.test(examId))throw Error("Selecione uma prova válida.");
  const {data:e,error}=await admin.from("simulado_exams").select("id,title,question_count,alternatives,original_start").eq("id",examId).eq("published",true).maybeSingle();
  if(error||!e)throw Error("Prova indisponível.");
  const file=fd.get("sheet");
  if(!(file instanceof File)||!file.size||file.size>3*1024*1024||!extensions[file.type])throw Error("Envie uma foto ou PDF de até 3 MB.");
  const b=Buffer.from(await file.arrayBuffer());
  const valid=file.type==="application/pdf"?b.subarray(0,5).toString()==="%PDF-":file.type==="image/jpeg"?b[0]===255&&b[1]===216:file.type==="image/png"?b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):b.subarray(0,4).toString()==="RIFF"&&b.subarray(8,12).toString()==="WEBP";
  if(!valid)throw Error("O arquivo não é uma foto ou PDF válido.");
  const {data:pending,error:checkError}=await admin.from("simulado_sheet_requests").select("id").eq("student_id",user.id).eq("exam_id",e.id).eq("status","pending").maybeSingle();
  if(checkError)throw Error("Não foi possível consultar os envios. Tente novamente.");
  if(pending)throw Error("Você já tem um cartão desta prova aguardando conferência.");
  const path=user.id+"/cartoes/"+randomUUID()+"."+extensions[file.type];
  const {error:uploadError}=await admin.storage.from(bucket).upload(path,b,{contentType:file.type,upsert:false});
  if(uploadError)throw Error("Não foi possível anexar o arquivo. Tente novamente.");
  const {error:saveError}=await admin.from("simulado_sheet_requests").insert({student_id:user.id,exam_id:e.id,exam_title:e.title,question_count:e.question_count,original_start:e.original_start,alternatives:e.alternatives,file_path:path});
  if(saveError){await admin.storage.from(bucket).remove([path]);throw Error(saveError.code==="23505"?"Você já tem um cartão aguardando conferência.":"Não foi possível registrar o envio. Tente novamente.");}
  refresh();return {success:true};
 }catch(e){return {error:errorMessage(e)};}
}
export async function finishMonitorSheet(id:string,answers:string[],feedback:string,media:unknown[]=[]):Promise<{success:true}|{error:string}>{
 try{
  await session(true);const s=await createSupabaseServerClient();
  if(!uuid.test(id)||!Array.isArray(answers)||answers.length<1||answers.length>300||answers.some(a=>typeof a!=="string"||!/^([A-Z]|-)$/.test(a)))throw Error("Confirme todas as marcações.");
  const {data,error}=await s.rpc("review_simulado_sheet_media",{p_request:id,p_answers:answers,p_feedback:String(feedback||"").trim().slice(0,2000),p_media:media,p_return:false});
  if(error||!data)throw Error("Não foi possível finalizar. Verifique se o cartão ainda está pendente e o gabarito completo.");
  refresh();revalidatePath("/acompanhamento-monitor/conferencias/"+id);return {success:true};
 }catch(e){return {error:errorMessage(e)};}
}
export async function returnMonitorSheet(id:string,feedback:string,media:unknown[]=[]):Promise<{success:true}|{error:string}>{
 try{
  await session(true);const s=await createSupabaseServerClient();
  const note=String(feedback||"").trim().slice(0,2000);
  if(!uuid.test(id)||(!note&&!media.length))throw Error("Informe o motivo da devolução.");
  const {data,error}=await s.rpc("review_simulado_sheet_media",{p_request:id,p_answers:[],p_feedback:note,p_media:media,p_return:true});
  if(error||!data)throw Error("Não foi possível devolver o cartão; ele pode já ter sido revisado.");
  refresh();revalidatePath("/acompanhamento-monitor/conferencias/"+id);return {success:true};
 }catch(e){return {error:errorMessage(e)};}
}
