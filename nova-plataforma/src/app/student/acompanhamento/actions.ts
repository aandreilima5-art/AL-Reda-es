"use server";
import {scheduleProfessionalNotificationDelivery} from "@/lib/notifications/delivery";

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function bookAccompanimentSlot(formData: FormData) {
  const slotId=String(formData.get("slot_id")||"").trim();
  if(!slotId) throw new Error("Horário inválido.");
  const supabase=await createSupabaseServerClient();
  const {data:{user}}=await supabase.auth.getUser();
  if(!user) redirect("/login");
  const {data:profile}=await supabase.from("profiles").select("role").eq("id",user.id).single();
  if(profile?.role!=="student") throw new Error("Ação exclusiva para alunos.");
  const file=formData.get("simulado");
  const notes=String(formData.get("student_notes")||"").trim();
  const submission=String(formData.get("submission_id")||"").trim();
  if(submission){
    if(!/^[a-f0-9-]{36}$/i.test(submission))throw Error("Conferência inválida.");
    const {error}=await supabase.rpc("book_accompaniment_result",{target_slot_id:slotId,target_submission:submission,target_student_notes:notes});
    if(error)throw Error(error.message);
    scheduleProfessionalNotificationDelivery();revalidatePath("/student/acompanhamento");revalidatePath("/student");revalidatePath("/acompanhamento-monitor");redirect("/student/acompanhamento?booked=1");
  }
  if(!(file instanceof File)||file.size===0) throw new Error("Anexe o arquivo do simulado para o monitor analisar.");
  if(file.size>15*1024*1024) throw new Error("O arquivo deve ter até 15 MB.");
  const allowed=["application/pdf","image/jpeg","image/png","image/webp"];
  if(!allowed.includes(file.type)) throw new Error("Envie o simulado em PDF, JPG, PNG ou WEBP.");
  const ext=file.type==="application/pdf"?"pdf":file.type==="image/png"?"png":file.type==="image/webp"?"webp":"jpg";
  const path=user.id+"/"+randomUUID()+"."+ext;
  const {error:uploadError}=await supabase.storage.from("simulado-acompanhamento").upload(path,file,{contentType:file.type,upsert:false});
  if(uploadError) throw new Error("Não foi possível enviar o simulado: "+uploadError.message);
  const {error}=await supabase.rpc("book_accompaniment_slot",{target_slot_id:slotId,target_simulado_path:path,target_student_notes:notes});
  if(error){await supabase.storage.from("simulado-acompanhamento").remove([path]);throw new Error(error.message);}
  scheduleProfessionalNotificationDelivery();
  revalidatePath("/student/acompanhamento");
  revalidatePath("/student");
  redirect("/student/acompanhamento?booked=1");
}
