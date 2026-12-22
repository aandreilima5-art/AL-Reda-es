"use server";

import {randomUUID} from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function bookMonitoringSlot(formData: FormData) {
  const slotId = String(formData.get("slot_id") || "").trim();
  if (!slotId) throw new Error("Horário inválido.");
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (profile?.role !== "student") throw new Error("Ação exclusiva para alunos.");
  const file=formData.get("essay_pdf");
  if(!(file instanceof File)||file.size<5||file.size>4*1024*1024||file.type!=="application/pdf")throw new Error("Envie a redação em PDF de até 4 MB.");
  if(new TextDecoder().decode(await file.slice(0,5).arrayBuffer())!=="%PDF-")throw new Error("O arquivo não é um PDF válido.");
  const path=user.id+"/"+randomUUID()+".pdf";
  const {error:uploadError}=await supabase.storage.from("monitoring-essays").upload(path,file,{contentType:"application/pdf",upsert:false});
  if(uploadError)throw new Error("Não foi possível enviar a redação: "+uploadError.message);
  const { error } = await supabase.rpc("book_monitoring_slot_with_pdf", { target_slot_id: slotId,target_pdf_path:path });
  if (error){await supabase.storage.from("monitoring-essays").remove([path]);throw new Error(error.message);}
  revalidatePath("/student/monitoria");
  revalidatePath("/student");
  redirect("/student/monitoria?booked=1");
}