"use server";
import {scheduleProfessionalNotificationDelivery} from "@/lib/notifications/delivery";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

async function requireCorrector() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  const { data: correctorAccess } = await supabase.from("corrector_profiles").select("profile_id,is_enabled").eq("profile_id", user.id).maybeSingle();
  if (!data || !["corrector","mentor"].includes(data.role) || !correctorAccess?.is_enabled) throw new Error("Apenas corretores habilitados podem acessar a agenda.");
  return { supabase, user };
}

export async function getMonitoringSlots(start: string, end: string) {
  const { supabase, user } = await requireCorrector();
  const { data, error } = await supabase.from("monitoring_availability_slots")
    .select("id,starts_at,ends_at,status")
    .eq("created_by", user.id).in("status", ["available","booked"]).gte("starts_at", start).lt("starts_at", end).order("starts_at");
  if (error) throw new Error(error.message);
  return data || [];
}

export async function getMonitoringManagement(start: string, end: string) {
  const { supabase } = await requireCorrector();
  const { data, error } = await supabase.rpc("list_corrector_monitoring_slots", {
    range_start: start,
    range_end: end
  });
  if (error) throw new Error(error.message);
  return data || [];
}

export async function setMonitoringSlot(start: string, available: boolean) {
  const { supabase } = await requireCorrector();
  const { error } = await supabase.rpc("corrector_set_monitoring_slot", {
    slot_start: start,
    make_available: available
  });
  if (error) throw new Error(error.message);
  revalidatePath("/corrector/monitoria");
  revalidatePath("/student/monitoria");
  return { success: true };
}

export async function confirmMonitoringBooking(formData: FormData) {
  const slotId = String(formData.get("slot_id") || "").trim();
  if (!slotId) throw new Error("Reserva inválida.");
  const { supabase } = await requireCorrector();
  const { error } = await supabase.rpc("confirm_monitoring_booking", { target_slot_id: slotId });
  if (error) throw new Error(error.message);
  scheduleProfessionalNotificationDelivery();
  revalidatePath("/corrector/monitoria");
  redirect("/corrector/monitoria?updated=confirmed");
}

export async function cancelMonitoringBooking(formData: FormData) {
  const slotId = String(formData.get("slot_id") || "").trim();
  const reason = String(formData.get("reason") || "Cancelada pelo monitor").trim();
  if (!slotId) throw new Error("Reserva inválida.");
  const { supabase } = await requireCorrector();
  const { error } = await supabase.rpc("cancel_monitoring_booking", {
    target_slot_id: slotId,
    reason
  });
  if (error) throw new Error(error.message);
  scheduleProfessionalNotificationDelivery();
  revalidatePath("/corrector/monitoria");
  revalidatePath("/student/monitoria");
  revalidatePath("/student");
  revalidatePath("/student/planos-creditos");
  revalidatePath("/student/historico");
  revalidatePath("/student/calendario");
  redirect("/corrector/monitoria?updated=cancelled");
}

export async function sendMonitoringMessage(formData: FormData) {
  const slotId = String(formData.get("slot_id") || "").trim();
  const message = String(formData.get("message") || "").trim();
  if (!slotId || !message) throw new Error("Informe a reserva e a mensagem.");
  const { supabase } = await requireCorrector();
  const { error } = await supabase.rpc("send_monitoring_student_message", {
    target_slot_id: slotId,
    message_text: message
  });
  if (error) throw new Error(error.message);
  scheduleProfessionalNotificationDelivery();
  revalidatePath("/corrector/monitoria");
  redirect("/corrector/monitoria?updated=message");
}

export async function saveMonitoringSlotsBatch(changes:{startsAt:string;available:boolean}[]){
 const {supabase}=await requireCorrector();
 if(!Array.isArray(changes)||changes.length>238)throw new Error("Selecione uma semana por vez.");
 const {error}=await supabase.rpc("corrector_set_monitoring_slots_batch",{target_changes:changes});
 if(error)throw new Error(error.message);
 revalidatePath("/corrector/monitoria");revalidatePath("/student/monitoria");
}


export async function getWeeklyMonitoringSlots(){
 const {supabase}=await requireCorrector();
 const {data,error}=await supabase.rpc("get_essay_monitor_weekly_slots");
 if(error)throw new Error(error.message);
 return (data||[]) as {day:number;minute:number}[];
}
export async function saveWeeklyMonitoringSlots(slots:{day:number;minute:number}[]){
 const {supabase}=await requireCorrector();
 if(!Array.isArray(slots)||slots.length>238||slots.some(s=>!Number.isInteger(s.day)||s.day<1||s.day>7||!Number.isInteger(s.minute)||s.minute<300||s.minute>1290||s.minute%30!==0))throw new Error("Horários inválidos.");
 const {data,error}=await supabase.rpc("save_essay_monitor_weekly_slots",{p_slots:slots});
 if(error)throw new Error(error.message);
 revalidatePath("/corrector/monitoria");revalidatePath("/student/monitoria");
 return {conflicts:Number(data||0)};
}

