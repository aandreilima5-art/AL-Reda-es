"use server";
import {randomUUID} from "node:crypto";
import {revalidatePath} from "next/cache";
import {redirect} from "next/navigation";
import {createSupabaseServerClient} from "@/lib/supabase/server";
export async function addPedagogicalNote(fd:FormData){
 const s=await createSupabaseServerClient();
 const {data:{user}}=await s.auth.getUser();if(!user)redirect("/login");
 const id=String(fd.get("student_id")||"");
 const {error}=await s.rpc("add_pedagogical_note",{target_student:id,target_service:String(fd.get("service")||""),target_observations:String(fd.get("observations")||""),target_improvements:String(fd.get("improvements")||""),target_next_steps:String(fd.get("next_steps")||""),target_booking:String(fd.get("booking_id")||"")||null});
 if(error)throw new Error(error.message);
 revalidatePath("/profissional/aluno/"+id);
 redirect("/profissional/aluno/"+id+"?tab=prontuario&saved=1");
}

export async function saveEssayMonitoringReport(fd:FormData){
 const s=await createSupabaseServerClient();
 const {data:{user}}=await s.auth.getUser();if(!user)redirect("/login");
 const id=String(fd.get("student_id")||"");
 const booking=String(fd.get("booking_id")||"");
 if(!/^[0-9a-f-]{36}$/i.test(id)||!/^[0-9a-f-]{36}$/i.test(booking))throw new Error("Atendimento inválido.");
 const url="/profissional/aluno/"+id+"?tab=prontuario&service=essay&booking="+booking;
 const scoreText=String(fd.get("score")||"").trim().replace(",",".");
 const maxText=String(fd.get("score_max")||"").trim().replace(",",".");
 const score=scoreText===""?null:Number(scoreText);
 const max=score===null?null:Number(maxText);
 if(score!==null&&(!Number.isFinite(score)||max===null||!Number.isFinite(max)||max<=0||max>1000000||score<0||score>max))redirect(url+"&reportError=score");
 const rubricId=String(fd.get("rubric_id")||"").trim();
 const criteria:Record<string,{score:number|null;feedback:string}>={};
 if(rubricId){
  for(const [key,value] of fd.entries()){
   if(!key.startsWith("criterion_score_"))continue;
   const criterion=key.slice("criterion_score_".length),raw=String(value).trim().replace(",",".");
   const grade=raw===""?null:Number(raw);
   if(!/^[0-9a-f-]{36}$/i.test(criterion)||(grade!==null&&(!Number.isFinite(grade)||grade<0)))redirect(url+"&reportError=criteria");
   criteria[criterion]={score:grade,feedback:String(fd.get("criterion_feedback_"+criterion)||"")};
  }
 }
 // Use a private bucket and a unique immutable key. The database will
 // recheck the booking, MIME metadata and file ownership before linking.
 const file=fd.get("corrected_pdf");
 const remove=fd.get("remove_corrected_pdf")==="on";
 let pdfPath:string|null=null;
 if(file instanceof File&&file.size>0){
  if(remove||file.size<5||file.size>4*1024*1024||!(file.type==="application/pdf"||(!file.type&&/\.pdf$/i.test(file.name)))||
   new TextDecoder().decode(await file.slice(0,5).arrayBuffer())!=="%PDF-")redirect(url+"&reportError=pdf");
  pdfPath=user.id+"/"+booking+"/"+randomUUID()+".pdf";
  const {error:uploadError}=await s.storage.from("monitoring-corrections").upload(pdfPath,file,{contentType:"application/pdf",upsert:false});
  if(uploadError)redirect(url+"&reportError=pdf");
 }
 const {data,error}=await s.rpc("save_essay_monitoring_report_with_pdf",{target_student:id,target_booking:booking,
  target_observations:String(fd.get("observations")||""),target_improvements:String(fd.get("improvements")||""),
  target_next_steps:String(fd.get("next_steps")||""),target_score:score,target_score_max:max,
  target_title:String(fd.get("essay_title")||""),target_feedback:String(fd.get("student_feedback")||""),
  target_student_improvements:String(fd.get("student_improvements")||""),target_student_next_steps:String(fd.get("student_next_steps")||""),
  target_publish:fd.get("publish_feedback")==="on",target_rubric:rubricId||null,target_criteria:criteria,
  target_pdf_action:pdfPath?"replace":remove?"remove":"keep",target_pdf_path:pdfPath});
 if(error){
  if(pdfPath)await s.storage.from("monitoring-corrections").remove([pdfPath]);
  redirect(url+"&reportError="+(/PDF/.test(error.message)?"pdf":rubricId?"criteria":"save"));
 }
 // Only delete a detached object after the database transaction succeeded.
 const previous=data?.previous_pdf_path;
 if(previous&&previous!==data?.pdf_path)await s.storage.from("monitoring-corrections").remove([previous]);
 revalidatePath("/profissional/aluno/"+id);
 revalidatePath("/corrector/monitoria");
 revalidatePath("/student");
 revalidatePath("/student/historico");
 revalidatePath("/student/monitoria");
 revalidatePath("/student/redacoes/monitoria/"+booking);
 redirect(url+"&saved=1");
}
