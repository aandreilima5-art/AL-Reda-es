"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function setTeacherAccess(formData: FormData) {
  const profileId = String(formData.get("profile_id") || "");
  const enabled = String(formData.get("enabled") || "") === "true";
  if (!profileId) redirect("/admin/professores/acessos?error=invalid");

  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: admin } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (admin?.role !== "admin") redirect("/");

  const { data: target } = await supabase.from("profiles").select("id").eq("id", profileId).maybeSingle();
  if (!target) redirect("/admin/professores/acessos?error=invalid");

  const { error: accessError } = await supabase.rpc("set_private_teacher_access", {
    target_profile_id: profileId,
    enabled
  });
  if (accessError) redirect("/admin/professores/acessos?error=access");

  // A seleção de disciplinas é salva junto com a permissão para evitar habilitar
  // um professor sem configurar o que ele pode ensinar.
  if (formData.get("subject_selection_present") === "true" && enabled) {
    const subjectIds = [...new Set(formData.getAll("subject_ids").map(String).filter(Boolean))];
    const { error: deactivateError } = await supabase
      .from("private_lesson_teacher_subjects")
      .update({ is_active: false })
      .eq("teacher_id", profileId);
    if (deactivateError) redirect("/admin/professores/acessos?error=subjects");

    if (subjectIds.length) {
      const rows = subjectIds.map(subject_id => ({ teacher_id: profileId, subject_id, is_active: true }));
      const { error: linkError } = await supabase
        .from("private_lesson_teacher_subjects")
        .upsert(rows, { onConflict: "teacher_id,subject_id" });
      if (linkError) redirect("/admin/professores/acessos?error=subjects");
    }
  }

  revalidatePath("/admin/professores/acessos");
  revalidatePath("/admin/professores/disciplinas");
  revalidatePath("/profissional");
  revalidatePath("/professor");
  revalidatePath("/student/aulas");
  redirect("/admin/professores/acessos?saved=1");
}
