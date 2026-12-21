"use server";

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const MAX_FILE_SIZE=25*1024*1024;
const ALLOWED_TYPES=new Set(["application/pdf","image/jpeg","image/png"]);

export async function submitEssay(formData:FormData) {
  const title=String(formData.get("title")||"").trim();
  const textValue=String(formData.get("submission_text")||"").trim();
  let courseId=String(formData.get("course_id")||"").trim()||null;
  const weeklyTopicId=String(formData.get("weekly_topic_id")||"").trim()||null;
  let promptId:string|null=null;
  const correctorId=String(formData.get("corrector_id")||"").trim();
  const uploaded=formData.get("essay_file");
  const file=uploaded instanceof File&&uploaded.size>0?uploaded:null;

  if(title.length<3||title.length>160) throw new Error("Informe um título entre 3 e 160 caracteres.");
  if(!textValue&&!file) throw new Error("Digite sua redação ou anexe um arquivo.");
  if(textValue.length>50000) throw new Error("O texto ultrapassa o limite de 50 mil caracteres.");
  if(!correctorId) throw new Error("Escolha um corretor para continuar.");
  if(file&&(file.size>MAX_FILE_SIZE||!ALLOWED_TYPES.has(file.type))) throw new Error("O arquivo deve ser PDF, JPG ou PNG e ter até 25 MB.");

  const supabase=await createSupabaseServerClient();
  const {data:{user}}=await supabase.auth.getUser();
  if(!user) redirect("/login");
  const {data:profile}=await supabase.from("profiles").select("role").eq("id",user.id).single();
  if(profile?.role!=="student") throw new Error("Ação exclusiva para alunos.");

  const now=new Date().toISOString();
  if(weeklyTopicId){
    const {data,error}=await supabase.rpc("resolve_student_weekly_essay_topic",{target_topic_id:weeklyTopicId});
    const topic=Array.isArray(data)?data[0]:data;
    if(error||!topic?.prompt_id) throw new Error("O tema semanal escolhido não está mais disponível. Atualize a página e selecione outro.");
    if(topic.course_id&&courseId&&courseId!==topic.course_id) throw new Error("Selecione o curso relacionado ao tema da semana.");
    courseId=topic.course_id||courseId;
    promptId=topic.prompt_id;
  }
  const [enrollmentResult,correctorResult]=await Promise.all([
    courseId
      ?supabase.from("course_enrollments").select("id")
        .eq("course_id",courseId).eq("student_id",user.id).eq("status","active")
        .lte("starts_at",now).or(`ends_at.is.null,ends_at.gt.${now}`).maybeSingle()
      :Promise.resolve({data:{id:"not-required"},error:null}),
    supabase.from("corrector_profiles").select("profile_id")
      .eq("profile_id",correctorId).eq("is_enabled",true).eq("is_available",true).maybeSingle()
  ]);
  if(courseId&&!enrollmentResult.data) throw new Error("Você não possui matrícula ativa neste curso.");
  if(!correctorResult.data) throw new Error("O corretor selecionado não está mais disponível.");

  const essayId=randomUUID();
  const {error:insertError}=await supabase.from("essays").insert({
    id:essayId,student_id:user.id,course_id:courseId,prompt_id:promptId,
    title,submission_text:textValue||"",status:"draft"
  });
  if(insertError) throw new Error(`Não foi possível criar a redação: ${insertError.message}`);

  if(file){
    const safeName=file.name.normalize("NFKD").replace(/[^a-zA-Z0-9._-]/g,"_").slice(-100)||"redacao";
    const storagePath=`${user.id}/${essayId}/${randomUUID()}-${safeName}`;
    const {error:uploadError}=await supabase.storage.from("essay-submissions").upload(storagePath,file,{
      contentType:file.type,upsert:false
    });
    if(uploadError) throw new Error(`Não foi possível enviar o arquivo: ${uploadError.message}. A redação foi preservada como rascunho; tente novamente.`);
    const {error:updateError}=await supabase.from("essays").update({
      storage_path:storagePath,submission_text:textValue||null
    }).eq("id",essayId).eq("student_id",user.id);
    if(updateError) throw new Error(`O arquivo foi enviado, mas não foi possível vinculá-lo: ${updateError.message}. Contate o suporte antes de reenviar.`);
  }

  const {error:submitError}=await supabase.rpc("submit_essay_with_corrector",{
    target_essay_id:essayId,target_corrector_id:correctorId
  });
  if(submitError) throw new Error(submitError.message.includes("créditos disponíveis")
    ?"Você não possui créditos disponíveis. Adquira um pacote ou assinatura para enviar a redação."
    :`Não foi possível concluir o envio: ${submitError.message}`);

  revalidatePath("/student/redacoes");
  revalidatePath("/student");
  revalidatePath("/corrector");
  redirect("/student/redacoes?submitted=1");
}


export async function resubmitReturnedEssay(formData:FormData) {
  const essayId=String(formData.get("essay_id")||"").trim();
  const textValue=String(formData.get("submission_text")||"").trim();
  const correctorId=String(formData.get("corrector_id")||"").trim();
  if(!essayId) throw new Error("Redação inválida.");
  if(!textValue||textValue.length>50000) throw new Error("Informe o texto atualizado (até 50 mil caracteres).");
  if(!correctorId) throw new Error("Escolha um corretor para o reenvio.");
  const supabase=await createSupabaseServerClient();
  const {data:{user}}=await supabase.auth.getUser();
  if(!user) redirect("/login");
  const {data:profile}=await supabase.from("profiles").select("role").eq("id",user.id).single();
  if(profile?.role!=="student") throw new Error("Ação exclusiva para alunos.");
  const {data:essay,error:essayError}=await supabase.from("essays").select("id,status,course_id")
    .eq("id",essayId).eq("student_id",user.id).eq("status","returned").single();
  if(essayError||!essay) throw new Error("Somente redações devolvidas podem ser reenviadas.");
  const now=new Date().toISOString();
  const [enrollmentResult,correctorResult]=await Promise.all([
    essay.course_id
      ?supabase.from("course_enrollments").select("id")
        .eq("course_id",essay.course_id).eq("student_id",user.id).eq("status","active")
        .lte("starts_at",now).or(`ends_at.is.null,ends_at.gt.${now}`).maybeSingle()
      :Promise.resolve({data:{id:"not-required"},error:null}),
    supabase.from("corrector_profiles").select("profile_id")
      .eq("profile_id",correctorId).eq("is_enabled",true).eq("is_available",true).maybeSingle()
  ]);
  if(essay.course_id&&!enrollmentResult.data) throw new Error("Sua matrícula neste curso não está ativa.");
  if(!correctorResult.data) throw new Error("O corretor selecionado não está mais disponível.");
  const {error:updateError}=await supabase.from("essays").update({submission_text:textValue}).eq("id",essayId).eq("student_id",user.id);
  if(updateError) throw new Error(`Não foi possível atualizar o texto: ${updateError.message}`);
  const {error:submitError}=await supabase.rpc("submit_essay_with_corrector",{
    target_essay_id:essayId,target_corrector_id:correctorId
  });
  if(submitError) throw new Error(submitError.message.includes("créditos disponíveis")
    ?"Você não possui créditos disponíveis para o reenvio."
    :`Não foi possível reenviar: ${submitError.message}`);
  revalidatePath("/student/redacoes");
  revalidatePath(`/student/redacoes/${essayId}`);
  revalidatePath("/corrector");
  redirect(`/student/redacoes/${essayId}?resent=1`);
}
