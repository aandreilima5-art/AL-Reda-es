"use server";
import {scheduleProfessionalNotificationDelivery} from "@/lib/notifications/delivery";

import {getPartnerMember} from "@/lib/partnerships/server";
import { randomUUID, createHash } from "crypto";
import { revalidatePath } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const MAX_FILE_SIZE=25*1024*1024;
const ALLOWED_TYPES=new Set(["application/pdf","image/jpeg","image/png"]);

export async function submitEssay(formData:FormData) {
  const title=String(formData.get("title")||"").trim();
  const textValue=String(formData.get("submission_text")||"").trim();
  const preferredRubricId=String(formData.get("preferred_rubric_id")||"").trim()||null;
  let courseId=String(formData.get("course_id")||"").trim()||null;
  const weeklyTopicId=String(formData.get("weekly_topic_id")||"").trim()||null;
  let promptId:string|null=null;
  const uploaded=formData.get("essay_file");
  const file=uploaded instanceof File&&uploaded.size>0?uploaded:null;

  if(title.length<3||title.length>160) throw new Error("Informe um título entre 3 e 160 caracteres.");
  if(!textValue&&!file) throw new Error("Digite sua redação ou anexe um arquivo.");
  if(textValue.length>50000) throw new Error("O texto ultrapassa o limite de 50 mil caracteres.");
  if(file&&(file.size>MAX_FILE_SIZE||!ALLOWED_TYPES.has(file.type))) throw new Error("O arquivo deve ser PDF, JPG ou PNG e ter até 25 MB.");

  const supabase=await createSupabaseServerClient();
  const {data:{user}}=await supabase.auth.getUser();
  if(!user) redirect("/login");
  const {data:profile}=await supabase.from("profiles").select("role").eq("id",user.id).single();
  if(profile?.role!=="student") throw new Error("Ação exclusiva para alunos.");
  const partner=await getPartnerMember(user.id);
  const essayHome=partner?"/parceria/redacoes":"/student/redacoes";
  const partnerThemeId=String(formData.get("partner_theme_id")||"").trim()||null;
  if(partner&&courseId)throw new Error("A conta institucional não utiliza cursos convencionais.");
  if(partnerThemeId&&(!partner||!/^[0-9a-f-]{36}$/i.test(partnerThemeId)))throw new Error("Tema institucional inválido.");

  if(weeklyTopicId&&partnerThemeId)throw new Error("Selecione apenas um tema por redação.");
  const now=new Date().toISOString();
  if(weeklyTopicId){
    const {data,error}=await supabase.rpc("resolve_student_weekly_essay_topic",{target_topic_id:weeklyTopicId});
    const topic=Array.isArray(data)?data[0]:data;
    if(error||!topic?.prompt_id) throw new Error("O tema semanal escolhido não está mais disponível. Atualize a página e selecione outro.");
    if(partner&&topic.course_id)throw new Error("A conta institucional utiliza apenas os temas semanais gerais.");
    if(topic.course_id&&courseId&&courseId!==topic.course_id) throw new Error("Selecione o curso relacionado ao tema da semana.");
    courseId=topic.course_id||courseId;
    promptId=topic.prompt_id;
  }
  const enrollmentResult=await (
    courseId
      ?supabase.from("course_enrollments").select("id")
        .eq("course_id",courseId).eq("student_id",user.id).eq("status","active")
        .lte("starts_at",now).or(`ends_at.is.null,ends_at.gt.${now}`).maybeSingle()
      :Promise.resolve({data:{id:"not-required"},error:null})
  );
  if(courseId&&!enrollmentResult.data) throw new Error("Você não possui matrícula ativa neste curso.");

  if(preferredRubricId){
    const {data:model,error}=await supabase.from("essay_rubrics").select("id").eq("id",preferredRubricId).eq("is_active",true).maybeSingle();
    if(error||!model)throw new Error("O modelo escolhido não está mais disponível. Selecione outro.");
  }
  const suppliedId=String(formData.get("submission_request_id")||"");
  const essayId=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(suppliedId)?suppliedId:randomUUID();
  const fileHash=file?createHash("sha256").update(Buffer.from(await file.arrayBuffer())).digest("hex"):null;
  const fingerprint=createHash("sha256").update(JSON.stringify(partnerThemeId?[title,textValue,courseId,promptId,preferredRubricId,fileHash,partnerThemeId]:[title,textValue,courseId,promptId,preferredRubricId,fileHash])).digest("hex");
  const {error:insertError}=await supabase.from("essays").upsert({
    id:essayId,student_id:user.id,course_id:courseId,prompt_id:promptId,
    title,submission_text:textValue||"",status:"draft",preferred_rubric_id:preferredRubricId,submission_fingerprint:fingerprint,...(partnerThemeId?{partner_theme_id:partnerThemeId}:{})
  },{onConflict:"id",ignoreDuplicates:true});
  if(insertError) throw new Error(`Não foi possível criar a redação: ${insertError.message}`);

  const {data:existing,error:existingError}=await supabase.from("essays").select("id,status,submission_fingerprint,storage_path").eq("id",essayId).eq("student_id",user.id).single();
  if(existingError||!existing)throw new Error("Não foi possível confirmar o envio.");
  if(existing.submission_fingerprint!==fingerprint)throw new Error("O conteúdo foi alterado após uma tentativa de envio. Atualize a página para iniciar um novo envio.");
  if(existing.status==="cancelled")throw new Error("Este envio foi cancelado. Atualize a página para iniciar outro.");
  if(existing.status!=="draft")redirect(essayHome+"?submitted=1");
  if(file&&!existing.storage_path){
    const safeName=file.name.normalize("NFKD").replace(/[^a-zA-Z0-9._-]/g,"_").slice(-100)||"redacao";
    const storagePath=`${user.id}/${essayId}/${fileHash}-${safeName}`;
    const {error:uploadError}=await supabase.storage.from("essay-submissions").upload(storagePath,file,{
      contentType:file.type,upsert:false
    });
    if(uploadError){
      // The other request may have uploaded the exact same immutable object.
      const existsAlready=String((uploadError as {statusCode?:string;message:string}).statusCode)==="409"||/already exists|duplicate/i.test(uploadError.message);
      if(!existsAlready)throw new Error(`Não foi possível enviar o arquivo: ${uploadError.message}. Tente novamente neste formulário.`);
    }
    const {error:updateError}=await supabase.from("essays").update({
      storage_path:storagePath,submission_text:textValue||null
    }).eq("id",essayId).eq("student_id",user.id).eq("status","draft");
    if(updateError) throw new Error(`O arquivo foi enviado, mas não foi possível vinculá-lo: ${updateError.message}. Contate o suporte antes de reenviar.`);
  }

  const {error:submitError}=await supabase.rpc("submit_essay_to_queue",{
    target_essay_id:essayId
  });
  if(submitError){
    const {data:current}=await supabase.from("essays").select("status,submission_fingerprint").eq("id",essayId).eq("student_id",user.id).maybeSingle();
    if(current?.submission_fingerprint===fingerprint&&["submitted","assigned","in_review","returned"].includes(current.status))redirect(essayHome+"?submitted=1");
    throw new Error(submitError.message.includes("créditos disponíveis")
      ?"Você não possui créditos disponíveis. Adquira um pacote ou assinatura para enviar a redação."
      :`Não foi possível concluir o envio: ${submitError.message}`);
  }

  scheduleProfessionalNotificationDelivery();
  revalidatePath("/student/redacoes");
  revalidatePath("/parceria","layout");
  revalidatePath("/student/historico");
  revalidatePath("/admin/redacoes");
  revalidatePath("/student");
  revalidatePath("/corrector");
  redirect(essayHome+"?submitted=1");
}


export async function submitEssaySafely(formData:FormData){
  try{await submitEssay(formData);return {message:""};}catch(error){unstable_rethrow(error);return {message:error instanceof Error?error.message:"Não foi possível concluir o envio."};}
}

export async function resubmitReturnedEssay(formData:FormData) {
  const essayId=String(formData.get("essay_id")||"").trim();
  const textValue=String(formData.get("submission_text")||"").trim();
  if(!essayId) throw new Error("Redação inválida.");
  if(!textValue||textValue.length>50000) throw new Error("Informe o texto atualizado (até 50 mil caracteres).");
  const supabase=await createSupabaseServerClient();
  const {data:{user}}=await supabase.auth.getUser();
  if(!user) redirect("/login");
  const {data:profile}=await supabase.from("profiles").select("role").eq("id",user.id).single();
  if(profile?.role!=="student") throw new Error("Ação exclusiva para alunos.");
  const partner=await getPartnerMember(user.id);
  const essayHome=partner?"/parceria/redacoes":"/student/redacoes";
  const {data:essay,error:essayError}=await supabase.from("essays").select("id,status,course_id")
    .eq("id",essayId).eq("student_id",user.id).eq("status","returned").single();
  if(essayError||!essay) throw new Error("Somente redações devolvidas podem ser reenviadas.");
  const now=new Date().toISOString();
  const enrollmentResult=await (
    essay.course_id
      ?supabase.from("course_enrollments").select("id")
        .eq("course_id",essay.course_id).eq("student_id",user.id).eq("status","active")
        .lte("starts_at",now).or(`ends_at.is.null,ends_at.gt.${now}`).maybeSingle()
      :Promise.resolve({data:{id:"not-required"},error:null})
  );
  if(essay.course_id&&!enrollmentResult.data) throw new Error("Sua matrícula neste curso não está ativa.");
  const {error:updateError}=await supabase.from("essays").update({submission_text:textValue}).eq("id",essayId).eq("student_id",user.id);
  if(updateError) throw new Error(`Não foi possível atualizar o texto: ${updateError.message}`);
  const {error:submitError}=await supabase.rpc("submit_essay_to_queue",{
    target_essay_id:essayId
  });
  if(submitError) throw new Error(submitError.message.includes("créditos disponíveis")
    ?"Você não possui créditos disponíveis para o reenvio."
    :`Não foi possível reenviar: ${submitError.message}`);
  scheduleProfessionalNotificationDelivery();
  revalidatePath("/student/redacoes");
  revalidatePath("/parceria","layout");
  revalidatePath("/student/historico");
  revalidatePath("/admin/redacoes");
  revalidatePath(`/student/redacoes/${essayId}`);
  revalidatePath("/corrector");
  redirect(`${essayHome}/${essayId}?resent=1`);
}
