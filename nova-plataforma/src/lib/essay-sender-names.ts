import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

// Call only with IDs returned by the authenticated user's own assigned essay
// query or the permission-checked shared queue RPC. Never accept client IDs.
export async function loadAuthorizedEssaySenderNames(authorizedEssayIds: string[]): Promise<Map<string, string>> {
  const ids = [...new Set(authorizedEssayIds)];
  if (!ids.length) return new Map();
  try {
    const db = createSupabaseAdminClient();
    const { data: essays, error } = await db.from("essays").select("id,student_id").in("id", ids);
    if (error) throw error;
    const studentIds = [...new Set((essays || []).map(essay => essay.student_id))];
    if (!studentIds.length) return new Map();
    const { data: profiles, error: profilesError } = await db.from("profiles").select("id,full_name").in("id", studentIds);
    if (profilesError) throw profilesError;
    const names = new Map((profiles || []).map(profile => [profile.id, profile.full_name?.trim()]));
    return new Map((essays || []).map(essay => [essay.id, names.get(essay.student_id) || "Aluno sem nome cadastrado"]));
  } catch {
    console.error("[essay-sender-names] Não foi possível consultar os nomes autorizados.");
    return new Map();
  }
}
