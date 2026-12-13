"use server";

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
    .eq("created_by", user.id).gte("starts_at", start).lt("starts_at", end).order("starts_at");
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
