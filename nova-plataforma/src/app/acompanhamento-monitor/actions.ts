"use server";

import { flushNotificationEvent } from "@/lib/notifications/delivery";
import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

async function requireMonitor() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data } = await supabase.from("accompaniment_monitor_profiles").select("profile_id,is_enabled").eq("profile_id", user.id).maybeSingle();
  if (!data || data.is_enabled !== true) redirect("/");
  return { supabase, user };
}

export async function getAccompanimentSlots(start: string, end: string) {
  const { supabase, user } = await requireMonitor();
  const { data, error } = await supabase.from("accompaniment_availability_slots")
    .select("id,starts_at,ends_at,status") .eq("monitor_id", user.id).in("status",["available","booked"])
    .gte("starts_at", start).lt("starts_at", end).order("starts_at");
  if (error) throw new Error(error.message);
  return data || [];
}

export async function setAccompanimentSlot(start: string, available: boolean) {
  const { supabase } = await requireMonitor();
  const { error } = await supabase.rpc("monitor_set_accompaniment_slot", {
    slot_start: start, make_available: available
  });
  if (error) throw new Error(error.message);
  revalidatePath("/acompanhamento-monitor");
  revalidatePath("/student/acompanhamento");
  return { success: true };
}

export async function updateAccompanimentBooking(formData: FormData) {
  const { supabase, user } = await requireMonitor();
  const id = String(formData.get("booking_id") || "");
  const feedback = String(formData.get("monitor_feedback") || "").trim().slice(0, 5000);
  const status = String(formData.get("status") || "scheduled");
  const rawScore = String(formData.get("score") || "").trim();
  const score = rawScore === "" ? null : Number(rawScore);
  if (score !== null && (!Number.isInteger(score) || score < 0 || score > 1000)) throw new Error("A nota deve ser um número inteiro entre 0 e 1000.");
  const file = formData.get("corrected_file");
  if (!id || !["scheduled","completed"].includes(status)) throw new Error("Dados do atendimento inválidos.");
  let correctedPath: string | null = null;
  if (file instanceof File && file.size > 0) {
    if (file.size > 15 * 1024 * 1024) throw new Error("O arquivo corrigido deve ter até 15 MB.");
    const allowed = ["application/pdf","image/jpeg","image/png","image/webp"];
    if (!allowed.includes(file.type)) throw new Error("Envie o arquivo corrigido em PDF, JPG, PNG ou WEBP.");
    const ext = file.type === "application/pdf" ? "pdf" : file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
    correctedPath = user.id + "/" + randomUUID() + "." + ext;
    const { error: uploadError } = await supabase.storage.from("simulado-acompanhamento").upload(correctedPath, file, { contentType: file.type, upsert: false });
    if (uploadError) throw new Error("Não foi possível enviar o arquivo corrigido: " + uploadError.message);
  }
  const { error } = await supabase.rpc("monitor_save_accompaniment_feedback_with_score", {
    target_booking_id: id,
    target_feedback: feedback,
    target_score: score,
    target_corrected_file_path: correctedPath,
    mark_completed: status === "completed"
  });
  if (error) {
    if (correctedPath) await supabase.storage.from("simulado-acompanhamento").remove([correctedPath]);
    throw new Error(error.message);
  }
  if(status==="completed") await flushNotificationEvent("simulado:"+id);
  revalidatePath("/acompanhamento-monitor");
  revalidatePath("/student/acompanhamento");
}

export async function saveAccompanimentSlotsBatch(changes: { startsAt: string; available: boolean }[]) {
  const { supabase } = await requireMonitor();
  if (!Array.isArray(changes) || changes.length < 1 || changes.length > 238) {
    throw new Error("Selecione pelo menos um horário e no máximo 238 alterações por vez.");
  }
  const seen = new Set<string>();
  for (const item of changes) {
    const start = String(item?.startsAt || "");
    const date = new Date(start);
    if (!start || Number.isNaN(date.getTime()) || typeof item?.available !== "boolean") {
      throw new Error("Há um horário inválido na seleção.");
    }
    if (date.getTime() <= Date.now() || date.getMinutes() % 30 !== 0 ||
        date.getSeconds() !== 0 || date.getMilliseconds() !== 0) {
      throw new Error("Todos os horários precisam ser futuros e começar em blocos de 30 minutos.");
    }
    const normalized = date.toISOString();
    if (seen.has(normalized)) throw new Error("A seleção contém horários duplicados.");
    seen.add(normalized);
  }

  const { data, error } = await supabase.rpc("monitor_set_accompaniment_slots_batch", {
    target_changes: changes
  });
  if (error) throw new Error(error.message);

  revalidatePath("/acompanhamento-monitor");
  revalidatePath("/student/acompanhamento");
  return { success: true, saved: Number(data) || changes.length };
}

export async function saveAccompanimentMeeting(formData: FormData) {
  const {supabase}=await requireMonitor();
  const bookingId=String(formData.get("booking_id")||"");
  const link=String(formData.get("meeting_url")||"").trim();
  if(link){
    let url:URL;
    try {url=new URL(link);} catch {throw new Error("Informe um endereço de chamada válido.");}
    if(url.protocol!=="https:"||url.username||url.password||link.length>1000)throw new Error("O endereço da chamada deve usar HTTPS.");
  }
  const {error}=await supabase.rpc("save_simulado_meeting",{target_booking:bookingId,target_url:link});
  if(error)throw new Error(error.message);
  revalidatePath("/acompanhamento-monitor");
  revalidatePath("/student/acompanhamento");
}

export async function saveFeedbackForm(_previous: { error?: string; success?: string }, formData: FormData) {
  try {
    await updateAccompanimentBooking(formData);
    return { success: "Devolutiva salva." };
  } catch (error) {
    // Preserve Next's authentication redirects.
    const { unstable_rethrow } = await import("next/navigation");
    unstable_rethrow(error);
    return { error: error instanceof Error ? error.message : "Não foi possível salvar a devolutiva." };
  }
}

export async function saveMeetingForm(_previous: { error?: string; success?: string }, formData: FormData) {
  try {
    await saveAccompanimentMeeting(formData);
    return { success: "Link salvo." };
  } catch (error) {
    const { unstable_rethrow } = await import("next/navigation");
    unstable_rethrow(error);
    return { error: error instanceof Error ? error.message : "Não foi possível salvar o link." };
  }
}
