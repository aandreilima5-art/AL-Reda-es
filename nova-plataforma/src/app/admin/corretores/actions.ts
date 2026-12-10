"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";

async function adminClient() {
  const supabase=await createSupabaseServerClient();
  const {data:{user}}=await supabase.auth.getUser();
  if(!user) throw new Error("Sessão expirada.");
  const {data:profile}=await supabase.from("profiles").select("role").eq("id",user.id).single();
  if(profile?.role!=="admin") throw new Error("Apenas administradores podem gerenciar corretores.");
  return {supabase,user};
}

export async function setCorrectorRole(formData:FormData) {
  const {supabase}=await adminClient();
  const userId=String(formData.get("user_id")||"").trim();
  const makeCorrector=String(formData.get("make_corrector")||"true")==="true";
  if(!userId) throw new Error("Selecione uma conta.");
  const {error}=await supabase.rpc("admin_set_profile_role",{target_user_id:userId,new_role:makeCorrector?"corrector":"student"});
  if(error) throw new Error(error.message);
  revalidatePath("/admin/corretores");
}

export async function updateCorrectorProfile(formData:FormData) {
  const {supabase}=await adminClient();
  const userId=String(formData.get("user_id")||"").trim();
  const bio=String(formData.get("bio")||"").trim().slice(0,2000);
  const available=String(formData.get("is_available")||"false")==="true";
  if(!userId) throw new Error("Corretor não informado.");
  const {error}=await supabase.from("corrector_profiles").update({bio,is_available:available}).eq("profile_id",userId);
  if(error) throw new Error(error.message);
  revalidatePath("/admin/corretores");
}

export async function createCorrectorSpecialty(formData:FormData) {
  const {supabase}=await adminClient();
  const name=String(formData.get("name")||"").trim().slice(0,100);
  if(name.length<2) throw new Error("Informe uma especialidade válida.");
  const {error}=await supabase.from("corrector_specialties").insert({name,active:true});
  if(error) throw new Error(error.message);
  revalidatePath("/admin/corretores");
}

export async function linkCorrectorSpecialty(formData:FormData) {
  const {supabase}=await adminClient();
  const userId=String(formData.get("user_id")||"").trim();
  const specialtyId=String(formData.get("specialty_id")||"").trim();
  if(!userId||!specialtyId) throw new Error("Selecione o corretor e a especialidade.");
  const {error}=await supabase.from("corrector_specialty_links").upsert({corrector_id:userId,specialty_id:specialtyId},{onConflict:"corrector_id,specialty_id"});
  if(error) throw new Error(error.message);
  revalidatePath("/admin/corretores");
}

export async function unlinkCorrectorSpecialty(formData:FormData) {
  const {supabase}=await adminClient();
  const userId=String(formData.get("user_id")||"").trim();
  const specialtyId=String(formData.get("specialty_id")||"").trim();
  if(!userId||!specialtyId) throw new Error("Associação não informada.");
  const {error}=await supabase.from("corrector_specialty_links").delete().eq("corrector_id",userId).eq("specialty_id",specialtyId);
  if(error) throw new Error(error.message);
  revalidatePath("/admin/corretores");
}

export async function setCorrectorRate(formData:FormData) {
  const {supabase,user}=await adminClient();
  const userId=String(formData.get("user_id")||"").trim();
  const amount=Number(String(formData.get("amount")||"").replace(",","."));
  if(!userId||!Number.isFinite(amount)||amount<0||amount>10000) throw new Error("Informe uma remuneração válida entre R$ 0 e R$ 10.000.");
  const {error}=await supabase.from("corrector_rates").insert({corrector_id:userId,amount,created_by:user.id,effective_at:new Date().toISOString()});
  if(error) throw new Error(error.message);
  revalidatePath("/admin/corretores");
}
