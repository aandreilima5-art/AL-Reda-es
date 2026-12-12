"use server";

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
  const { error } = await supabase.rpc("book_monitoring_slot", { target_slot_id: slotId });
  if (error) throw new Error(error.message);
  revalidatePath("/student/monitoria");
  revalidatePath("/student");
  redirect("/student/monitoria?booked=1");
}