"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";

async function adminClient() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Sessão expirada.");
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (profile?.role !== "admin") throw new Error("Apenas administradores podem gerenciar instrutores.");
  return supabase;
}

export async function setInstructorRole(formData: FormData) {
  const supabase = await adminClient();
  const userId = String(formData.get("user_id") || "");
  const promote = String(formData.get("promote") || "") === "true";
  if (!userId) throw new Error("Selecione uma conta.");
  const { error } = await supabase.rpc("admin_set_instructor_role", {
    target_user_id: userId,
    should_be_instructor: promote
  });
  if (error) throw new Error(error.message);
  revalidatePath("/admin/instrutores");
}

export async function assignInstructor(formData: FormData) {
  const supabase = await adminClient();
  const userId = String(formData.get("user_id") || "");
  const courseId = String(formData.get("course_id") || "");
  if (!userId || !courseId) throw new Error("Selecione o instrutor e o curso.");

  const { data: profile, error: profileError } = await supabase.from("profiles").select("role").eq("id", userId).single();
  if (profileError || profile?.role !== "instructor") throw new Error("A conta selecionada não possui perfil de instrutor.");

  const { error } = await supabase.from("course_instructors").upsert({
    instructor_id: userId,
    course_id: courseId,
    active: true
  }, { onConflict: "course_id,instructor_id" });
  if (error) throw new Error(error.message);
  revalidatePath("/admin/instrutores");
}

export async function deactivateInstructorCourse(formData: FormData) {
  const supabase = await adminClient();
  const userId = String(formData.get("user_id") || "");
  const courseId = String(formData.get("course_id") || "");
  if (!userId || !courseId) throw new Error("Associação não informada.");
  const { error } = await supabase.from("course_instructors")
    .update({ active: false })
    .eq("instructor_id", userId)
    .eq("course_id", courseId);
  if (error) throw new Error(error.message);
  revalidatePath("/admin/instrutores");
}
