"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function markLessonCompleted(formData: FormData) {
  const courseId = String(formData.get("course_id") || "").trim();
  const lessonId = String(formData.get("lesson_id") || "").trim();
  if (!courseId || !lessonId) throw new Error("Curso ou aula inválidos.");
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Sessão expirada. Entre novamente.");
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (profile?.role !== "student") throw new Error("Ação exclusiva para alunos.");
  const { data: enrollment } = await supabase.from("course_enrollments").select("id")
    .eq("course_id", courseId).eq("student_id", user.id).eq("status", "active")
    .lte("starts_at", new Date().toISOString()).or(`ends_at.is.null,ends_at.gt.${new Date().toISOString()}`).maybeSingle();
  if (!enrollment) throw new Error("Você não possui matrícula ativa neste curso.");
  const { data: lesson, error: lessonError } = await supabase.from("course_lessons")
    .select("id,course_modules!inner(course_id)").eq("id", lessonId)
    .eq("course_modules.course_id", courseId).single();
  if (lessonError || !lesson) throw new Error("A aula não pertence a este curso ou não está disponível.");
  const { error } = await supabase.from("lesson_progress").upsert({
    lesson_id: lessonId, student_id: user.id, completed_at: new Date().toISOString()
  }, { onConflict: "lesson_id,student_id" });
  if (error) throw new Error(`Não foi possível atualizar o progresso: ${error.message}`);
  revalidatePath(`/student/cursos/${courseId}`);
}
