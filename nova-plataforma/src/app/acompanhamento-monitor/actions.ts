"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

async function requireMonitor() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data } = await supabase.from("accompaniment_monitor_profiles").select("profile_id,is_enabled").eq("profile_id", user.id).maybeSingle();
  if (!data?.is_enabled) redirect("/");
  return { supabase, user };
}

export async function getAccompanimentSlots(start: string, end: string) {
  const { supabase, user } = await requireMonitor();
  const { data, error } = await supabase.from("accompaniment_availability_slots")
    .select("id,starts_at,ends_at,status").eq("monitor_id", user.id)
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
  if (!id || !["scheduled","completed"].includes(status)) throw new Error("Dados do atendimento inválidos.");
  const { error } = await supabase.from("accompaniment_bookings")
    .update({ monitor_feedback: feedback || null, status, updated_at: new Date().toISOString() })
    .eq("id", id).eq("monitor_id", user.id);
  if (error) throw new Error(error.message);
  revalidatePath("/acompanhamento-monitor");
  revalidatePath("/student/acompanhamento");
}
