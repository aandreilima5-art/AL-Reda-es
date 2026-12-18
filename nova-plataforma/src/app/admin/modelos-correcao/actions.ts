"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

async function admin() {
 const supabase=await createSupabaseServerClient();
 const {data:{user}}=await supabase.auth.getUser();
 if(!user) redirect("/login");
 const {data:p}=await supabase.from("profiles").select("role").eq("id",user.id).single();
 if(p?.role!=="admin") throw new Error("Apenas administradores podem gerenciar modelos.");
 return supabase;
}
export async function saveCorrectionModel(formData:FormData) {
 const supabase=await admin();
 const title=String(formData.get("title")||"").trim();
 const description=String(formData.get("description")||"").trim();
 const instructions=String(formData.get("instructions")||"").trim();
 const maxScore=Number(formData.get("max_score"));
 const lines=String(formData.get("criteria")||"").split("\n").map(x=>x.trim()).filter(Boolean);
 if(title.length<2||title.length>120) throw new Error("Informe um nome válido para o modelo.");
 if(!Number.isFinite(maxScore)||maxScore<=0||maxScore>100000) throw new Error("Nota máxima inválida.");
 if(!lines.length) throw new Error("Cadastre pelo menos um critério.");
 const criteria=lines.map((line,i)=>{
   const [name,maxRaw,detail]=line.split("|").map(x=>x?.trim()||"");
   const max=Number(maxRaw);
   if(!name||!Number.isFinite(max)||max<=0) throw new Error("Cada linha deve seguir: Critério | Nota máxima | Orientação (opcional).");
   return {title:name,description:detail||null,max_score:max,sort_order:i+1};
 });
 const sum=criteria.reduce((s,c)=>s+c.max_score,0);
 if(Math.abs(sum-maxScore)>0.01) throw new Error("A soma das notas máximas dos critérios deve ser igual à nota máxima do modelo.");
 const {data:rubric,error}=await supabase.from("essay_rubrics").insert({
   title,description:description||null,instructions:instructions||null,max_score:maxScore,is_active:true
 }).select("id").single();
 if(error||!rubric) throw new Error(error?.message||"Não foi possível criar o modelo.");
 const {error:criteriaError}=await supabase.from("rubric_criteria").insert(criteria.map(c=>({...c,rubric_id:rubric.id})));
 if(criteriaError){await supabase.from("essay_rubrics").delete().eq("id",rubric.id);throw new Error(criteriaError.message);}
 revalidatePath("/admin/modelos-correcao"); revalidatePath("/corrector");
}
export async function archiveCorrectionModel(formData:FormData) {
 const supabase=await admin(); const id=String(formData.get("id")||"");
 if(!id) throw new Error("Modelo inválido.");
 const {error}=await supabase.from("essay_rubrics").update({is_active:false}).eq("id",id);
 if(error) throw new Error(error.message);
 revalidatePath("/admin/modelos-correcao"); revalidatePath("/corrector");
}
