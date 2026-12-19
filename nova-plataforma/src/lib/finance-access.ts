import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createHmac } from "node:crypto";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const FINANCE_COOKIE="rsa_finance_unlock";
export const FINANCE_TTL=15*60;
export function configuredPin(){const pin=process.env.FINANCE_PIN||"";return /^\d{4}$/.test(pin)?pin:null;}
export function financeTokenHash(token:string,pin:string){return createHmac("sha256",pin).update(token).digest("hex");}
export async function requireFinanceAdmin(){
  const s=await createSupabaseServerClient();
  const {data:{user}}=await s.auth.getUser();
  if(!user)redirect("/login");
  const {data:profile}=await s.from("profiles").select("role").eq("id",user.id).maybeSingle();
  if(profile?.role!=="admin")redirect("/");
  return user;
}
export async function readFinanceGate(){
  const user=await requireFinanceAdmin(),pin=configuredPin();
  if(!pin)return {user,configured:false,unlocked:false};
  const token=(await cookies()).get(FINANCE_COOKIE)?.value;
  if(!token||!/^[a-f0-9]{64}$/.test(token))return {user,configured:true,unlocked:false};
  const db=createSupabaseAdminClient();
  const {data,error}=await db.from("finance_access_sessions").select("token_hash").eq("token_hash",financeTokenHash(token,pin)).eq("profile_id",user.id).gt("expires_at",new Date().toISOString()).maybeSingle();
  return {user,configured:true,unlocked:!error&&!!data};
}
export async function requireFinanceAccess(){
  const gate=await readFinanceGate();
  if(!gate.unlocked)redirect("/admin/financeiro?error=locked");
  return {user:gate.user,db:createSupabaseAdminClient()};
}