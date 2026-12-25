import "server-only";
import {unstable_cache} from "next/cache";
import {createClient} from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { SUPPORT_DEFAULT_NUMBER,normalizeBrazilianPhone } from "./shared";
import { redirect } from "next/navigation";

const readPublicSupportSettings=unstable_cache(async()=>{
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL, key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if(!url||!key)throw new Error("Supabase não configurado.");
  const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
  const {data,error}=await db.from("support_settings").select("whatsapp_number,business_hours").eq("singleton",true).maybeSingle();
  if(error)throw error;
  return {number:normalizeBrazilianPhone(String(data?.whatsapp_number||""))||SUPPORT_DEFAULT_NUMBER,hours:String(data?.business_hours||"")};
},["public-support-settings-v1"],{revalidate:300,tags:["public-support-settings"]});
export async function getSupportSettings(){
  try{return await readPublicSupportSettings();}catch{return {number:SUPPORT_DEFAULT_NUMBER,hours:""};}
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
