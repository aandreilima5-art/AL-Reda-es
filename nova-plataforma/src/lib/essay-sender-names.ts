import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

// Call only with IDs returned by the authenticated user's own assigned essay
// query or the permission-checked shared queue RPC. Never accept client IDs.
export async function loadAuthorizedEssaySenderNames(authorizedEssayIds: string[]): Promise<Map<string, string>> {
  const ids = [...new Set(authorizedEssayIds)];
  if (!ids.length) return new Map();
  try {
    const db = createSupabaseAdminClient();
    const {data:essays,error}=await db.from("essays").select("id,student:profiles!essays_student_id_fkey(full_name)").in("id",ids);
    if(error)throw error;
    return new Map((essays||[]).map((essay)=>{
      const profile=Array.isArray(essay.student)?essay.student[0]:essay.student;
      return [essay.id,profile?.full_name?.trim()||"Aluno sem nome cadastrado"];
    }));
  } catch {
    console.error("[essay-sender-names] Não foi possível consultar os nomes autorizados.");
    return new Map();
  }
}
