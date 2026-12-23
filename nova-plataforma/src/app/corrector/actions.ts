"use server";

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { validateDigitalFeedback, pathForAudio, orderedCriteria, type SourceSnapshot } from "@/lib/digital-essay";
import { flushNotificationEvent } from "@/lib/notifications/delivery";

const MAX_FILE_SIZE=25*1024*1024;
const ALLOWED_TYPES=new Set(["application/pdf","image/jpeg","image/png","text/plain","application/msword","application/vnd.openxmlformats-officedocument.wordprocessingml.document"]);

async function requireCorrector() {
  const supabase=await createSupabaseServerClient();
  const {data:{user}}=await supabase.auth.getUser();
  if(!user) redirect("/login");
  const {data:profile}=await supabase.from("profiles").select("role").eq("id",user.id).single();
  const {data:correctorAccess}=await supabase.from("corrector_profiles").select("profile_id,is_enabled").eq("profile_id",user.id).maybeSingle();
  if(!profile||!correctorAccess?.is_enabled) throw new Error("Acesso exclusivo para corretores habilitados.");
  return {supabase,user};
}

export async function claimEssay(formData:FormData) {
  const essayId=String(formData.get("essay_id")||"").trim();
  const {supabase}=await requireCorrector();
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(essayId)) {
    redirect("/corrector?queue=unavailable#fila-geral");
  }
  const {data,error}=await supabase.rpc("claim_shared_essay",{target_essay_id:essayId});
  if(error||!data) {
    revalidatePath("/corrector");
    redirect("/corrector?queue=unavailable#fila-geral");
  }
  revalidatePath("/corrector");
  revalidatePath("/student/historico");
  revalidatePath("/admin/redacoes");
  redirect(`/corrector/redacoes/${data}`);
}

export async function saveCorrection(formData:FormData) {
  const assignmentId=String(formData.get("assignment_id")||"").trim();
  const essayId=String(formData.get("essay_id")||"").trim();
  const status=String(formData.get("status")||"draft");
  const feedback=String(formData.get("general_feedback")||"").trim();
  const scoreRaw=String(formData.get("score")||"").trim();
  const rubricId=String(formData.get("rubric_id")||"").trim();
  const criterionEntries=[...formData.entries()].filter(([key])=>key.startsWith("criterion_"));
  const requestedScores=Object.fromEntries(criterionEntries.map(([key,value])=>[key.slice(10),String(value).trim()]));
  const rawDigital=String(formData.get("digital_feedback")||"");
  const sourceKind=String(formData.get("source_kind")||"");
  const audioPath=String(formData.get("audio_storage_path")||"").trim()||null;
  const uploaded=formData.get("correction_file");
  const file=uploaded instanceof File&&uploaded.size>0?uploaded:null;
  if(!assignmentId||!essayId) throw new Error("Identificação da redação inválida.");
  if(!["draft","in_progress","completed"].includes(status)) throw new Error("Status de correção inválido.");
  const score=scoreRaw===""?null:Number(scoreRaw);
  if(score!==null&&(!Number.isFinite(score)||score<0)) throw new Error("Pontuação inválida.");
  if(status==="completed"&&!feedback) throw new Error("Inclua um parecer geral antes de concluir a correção.");
  if(file&&(file.size>MAX_FILE_SIZE||!ALLOWED_TYPES.has(file.type))) throw new Error("O arquivo deve ser PDF, JPG, PNG, TXT, DOC ou DOCX e ter até 25 MB.");
  const {supabase,user}=await requireCorrector();
  if(!rubricId) throw new Error("Selecione o modelo de correção.");
  const {data:rubric,error:rubricError}=await supabase.from("essay_rubrics").select("id,title,max_score,instructions,rubric_criteria(id,title,description,max_score,sort_order)").eq("id",rubricId).eq("is_active",true).single();
  if(rubricError||!rubric) throw new Error("O modelo selecionado não está disponível.");
  const criteria=orderedCriteria((rubric.rubric_criteria||[]) as Array<{id:string;title:string;max_score:number;description:string|null;sort_order:number}>);
  const scoreRows=criteria.map(c=>{const raw=requestedScores[c.id]||"";const value=raw===""?null:Number(raw);if(value!==null&&(!Number.isFinite(value)||value<0||value>Number(c.max_score))) throw new Error(`Nota inválida para ${c.title}.`);return {criterion_id:c.id,title:c.title,score:value,max_score:Number(c.max_score)};});
  const completedScores=scoreRows.length>0&&scoreRows.every(x=>x.score!==null);
  const calculatedScore=completedScores?scoreRows.reduce((sum,x)=>sum+(x.score||0),0):null;
  if(score!==null&&score>Number(rubric.max_score)) throw new Error("A nota final ultrapassa o limite deste modelo.");
  if(status==="completed"&&!completedScores) throw new Error("Preencha a pontuação de todos os critérios antes de concluir.");
  const finalScore=score===null?calculatedScore:score;
  const {data:assignment,error:assignmentError}=await supabase.from("essay_assignments")
    .select("id,essay_id,corrector_id,status").eq("id",assignmentId).eq("essay_id",essayId)
    .eq("corrector_id",user.id).eq("status","active").single();
  if(assignmentError||!assignment) throw new Error("Esta redação não está mais atribuída a você.");
  const {data:original,error:originalError}=await supabase.from("essays").select("submission_text,storage_path").eq("id",essayId).single();
  if(originalError||!original)throw new Error("Não foi possível consultar o original da redação.");
  let digitalFeedback=null;
  if(rawDigital){
    const source:SourceSnapshot|null=sourceKind==="text"&&original.submission_text?.trim()?{kind:"text",text:original.submission_text}:sourceKind==="file"&&original.storage_path?{kind:"file",path:original.storage_path}:null;
    if(!source)throw new Error("O documento original selecionado não está disponível.");
    digitalFeedback=validateDigitalFeedback(rawDigital,criteria,source);
  }
  if(audioPath){
    if(!pathForAudio(user.id,assignmentId,audioPath))throw new Error("O áudio não pertence a esta correção.");
    const {data:audio,error:audioError}=await supabase.storage.from("essay-correction-audio").createSignedUrl(audioPath,60);
    if(audioError||!audio?.signedUrl)throw new Error("O áudio ainda não foi enviado. Tente anexá-lo novamente.");
  }
  const {data:existing,error:existingError}=await supabase.from("essay_corrections")
    .select("id,status,correction_storage_path,started_at,audio_storage_path").eq("assignment_id",assignmentId).maybeSingle();
  if(existingError) throw new Error(`Não foi possível consultar a correção: ${existingError.message}`);

  if(existing?.status==="completed")throw new Error("Esta correção já foi concluída.");

  // The database has UNIQUE(assignment_id). Upsert with ignoreDuplicates makes
  // simultaneous first saves converge on the same correction instead of
  // surfacing a duplicate-key error to one of the requests.
  let correctionId=existing?.id;
  let storagePath=existing?.correction_storage_path||null;
  let startedAt=existing?.started_at||null;
  if(!correctionId){
    const {data:created,error:createError}=await supabase.from("essay_corrections")
      .upsert({
        essay_id:essayId,assignment_id:assignmentId,corrector_id:user.id,status:"draft"
      },{onConflict:"assignment_id",ignoreDuplicates:true})
      .select("id,correction_storage_path,started_at").maybeSingle();
    if(createError) throw new Error(`Não foi possível iniciar a correção: ${createError.message}`);
    correctionId=created?.id;
    storagePath=created?.correction_storage_path||null;
    if(!correctionId){
      const {data:concurrent,error:concurrentError}=await supabase.from("essay_corrections")
        .select("id,correction_storage_path,started_at").eq("assignment_id",assignmentId).single();
      if(concurrentError||!concurrent) throw new Error("Não foi possível recuperar a correção iniciada. Atualize a página e tente novamente.");
      correctionId=concurrent.id;
      storagePath=concurrent.correction_storage_path||null;
      startedAt=concurrent.started_at||null;
    }
  }
  if(file){
    const safeName=file.name.normalize("NFKD").replace(/[^a-zA-Z0-9._-]/g,"_").slice(-100)||"correcao";
    const nextPath=`${essayId}/${correctionId}/${randomUUID()}-${safeName}`;
    const {error:pathError}=await supabase.from("essay_corrections")
      .update({correction_storage_path:nextPath}).eq("id",correctionId);
    if(pathError) throw new Error(`Não foi possível preparar o arquivo: ${pathError.message}`);
    const {error:uploadError}=await supabase.storage.from("essay-corrections").upload(nextPath,file,{contentType:file.type,upsert:false});
    if(uploadError){
      await supabase.from("essay_corrections").update({correction_storage_path:storagePath}).eq("id",correctionId);
      throw new Error(`Falha ao enviar o arquivo corrigido: ${uploadError.message}`);
    }
    storagePath=nextPath;
  }
  const payload={
    status,score:finalScore,general_feedback:feedback||null,
    rubric_id:rubricId,criterion_scores:scoreRows,
    rubric_snapshot:{id:rubric.id,title:rubric.title,max_score:Number(rubric.max_score),instructions:rubric.instructions,criteria:criteria.map(c=>({id:c.id,title:c.title,description:c.description,max_score:Number(c.max_score),sort_order:c.sort_order}))},
    correction_storage_path:storagePath,
    ...(rawDigital?{digital_feedback:digitalFeedback,audio_storage_path:audioPath}:{}),
    started_at:startedAt||(status==="draft"?null:new Date().toISOString()),
    completed_at:status==="completed"?new Date().toISOString():null
  };
  const {data:saved,error:saveError}=await supabase.from("essay_corrections").update(payload).eq("id",correctionId).neq("status","completed").select("id").maybeSingle();
  if(saveError) throw new Error(`Não foi possível salvar a correção: ${saveError.message}`);
  if(!saved)throw new Error("Esta correção já foi concluída ou não está mais atribuída a você.");
  revalidatePath("/corrector");
  revalidatePath(`/corrector/redacoes/${assignmentId}`);
  revalidatePath("/student/redacoes");
  revalidatePath(`/student/redacoes/${essayId}`);
  if(rawDigital&&existing?.audio_storage_path&&existing.audio_storage_path!==audioPath){
    // The private bucket permits deletion of a recording only after it is unreferenced.
    await supabase.storage.from("essay-correction-audio").remove([existing.audio_storage_path]);
  }
  if(status==="completed") {
    await flushNotificationEvent("essay:"+correctionId);
  }
  return {success:true,completed:status==="completed"};
}

export async function saveDigitalCorrection(formData:FormData):Promise<{success:boolean;completed?:boolean;error?:string}> {
  try{return await saveCorrection(formData);}
  catch(error){unstable_rethrow(error);return {success:false,error:error instanceof Error?error.message:"Não foi possível salvar a correção."};}
}
