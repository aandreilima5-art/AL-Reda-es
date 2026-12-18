"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

async function adminClient() {
  const supabase=await createSupabaseServerClient();
  const {data:{user}}=await supabase.auth.getUser();
  if(!user) redirect("/login");
  const {data:profile}=await supabase.from("profiles").select("role").eq("id",user.id).single();
  if(profile?.role!=="admin") throw new Error("Apenas administradores podem gerenciar temas.");
  return {supabase,user};
}

export async function saveAxis(formData:FormData) {
  const {supabase,user}=await adminClient();
  const id=String(formData.get("id")||"").trim();
  const name=String(formData.get("name")||"").trim();
  const description=String(formData.get("description")||"").trim();
  if(name.length<2||name.length>100) throw new Error("O nome do eixo deve ter entre 2 e 100 caracteres.");
  const payload={name,description:description||null,is_active:true};
  const result=id
    ?await supabase.from("essay_axes").update(payload).eq("id",id)
    :await supabase.from("essay_axes").insert({...payload,created_by:user.id});
  if(result.error) throw new Error(result.error.message);
  revalidatePath("/admin/temas");
  revalidatePath("/admin/inteligencia-pedagogica");
}

export async function archiveAxis(formData:FormData) {
  const {supabase}=await adminClient();
  const id=String(formData.get("id")||"").trim();
  if(!id) throw new Error("Eixo inválido.");
  const {error}=await supabase.from("essay_axes").update({is_active:false}).eq("id",id);
  if(error) throw new Error(error.message);
  revalidatePath("/admin/temas");
}

export async function saveTheme(formData:FormData) {
  const {supabase,user}=await adminClient();
  const id=String(formData.get("id")||"").trim();
  const title=String(formData.get("title")||"").trim();
  const statement=String(formData.get("statement")||"").trim();
  const instructions=String(formData.get("instructions")||"").trim();
  const axisId=String(formData.get("axis_id")||"").trim()||null;
  const courseId=String(formData.get("course_id")||"").trim()||null;
  if(title.length<3||title.length>180||statement.length<10) throw new Error("Informe título e proposta de redação.");
  const payload={title,statement,instructions:instructions||null,axis_id:axisId,course_id:courseId,status:"published" as const,archived_at:null};
  const result=id
    ?await supabase.from("essay_prompts").update(payload).eq("id",id)
    :await supabase.from("essay_prompts").insert({...payload,created_by:user.id});
  if(result.error) throw new Error(result.error.message);
  revalidatePath("/admin/temas");
  revalidatePath("/student/redacoes");
}

export async function archiveTheme(formData:FormData) {
  const {supabase}=await adminClient();
  const id=String(formData.get("id")||"").trim();
  if(!id) throw new Error("Tema inválido.");
  const {error}=await supabase.from("essay_prompts").update({status:"archived",archived_at:new Date().toISOString()}).eq("id",id);
  if(error) throw new Error(error.message);
  revalidatePath("/admin/temas");
  revalidatePath("/student/redacoes");
}
