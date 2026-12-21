import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { SUPPORT_DEFAULT_NUMBER } from "./shared";
import { redirect } from "next/navigation";

export async function getSupportSettings() {
  try {
    const db=await createSupabaseServerClient();
    const {data,error}=await db.from("support_settings").select("whatsapp_number,business_hours").eq("singleton",true).maybeSingle();
    if(!error&&data)return {number:data.whatsapp_number as string,hours:data.business_hours as string};
  }catch{/* Existing number remains usable before the migration. */}
  return {number:SUPPORT_DEFAULT_NUMBER,hours:""};
}
export async function requireSupportActor() {
  const db=await createSupabaseServerClient();
  const {data:{user}}=await db.auth.getUser();
  if(!user)redirect("/login?next=/atendimento");
  const [{data:profile},{data:memberships,error}]=await Promise.all([
    db.from("profiles").select("id,full_name,role").eq("id",user.id).maybeSingle(),
    db.from("support_agent_departments").select("department").eq("profile_id",user.id)
  ]);
  if(!profile)redirect("/login");
  const admin=profile.role==="admin";
  return {db,user,profile,admin,sectors:(memberships||[]).map(x=>x.department as string),migrationError:!!error};
}
