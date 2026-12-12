"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

async function requireAdmin() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (data?.role !== "admin") throw new Error("Apenas administradores podem acessar a agenda.");
  return supabase;
}

export async function getMonitoringSlots(start: string, end: string) {
  const supabase = await requireAdmin();
  const { data, error } = await supabase.from("monitoring_availability_slots")
    .select("id,starts_at,ends_at,status")
    .gte("starts_at", start).lt("starts_at", end).order("starts_at");
  if (error) throw new Error(error.message);
  return data || [];
}

export async function setMonitoringSlot(start: string, available: boolean) {
  const supabase = await requireAdmin();
  const { error } = await supabase.rpc("admin_set_monitoring_slot", {
    slot_start: start,
    make_available: available
  });
  if (error) throw new Error(error.message);
  revalidatePath("/admin/monitoria");
  return { success: true };
}
