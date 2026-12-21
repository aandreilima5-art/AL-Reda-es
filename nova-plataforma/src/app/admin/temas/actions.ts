"use server";

import { after } from "next/server";
import { dispatchDashboardNotices } from "@/lib/notifications/delivery";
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

const pdfFields=[["support","support_pdf_path","support_pdf_name"],["sheet","answer_sheet_pdf_path","answer_sheet_pdf_name"]] as const;
function pdfChanges(formData:FormData) {
  const changes:Record<string,string|null>={};
  for(const [kind,pathKey,nameKey] of pdfFields){
    const path=String(formData.get(pathKey)||"").trim();
    const name=String(formData.get(nameKey)||"").trim();
    if(path||name){changes[pathKey]=path||null;changes[nameKey]=name||null;}
    else if(formData.get("remove_"+kind)==="on"){changes[pathKey]=null;changes[nameKey]=null;}
  }
  return changes;
}
function refreshThemes(){
  revalidatePath("/admin/temas");
  revalidatePath("/student/redacoes","layout");
  revalidatePath("/student/redacoes");
  revalidatePath("/student/redacoes/temas");
  revalidatePath("/student");
}
export async function saveTheme(formData:FormData) {
  const {supabase,user}=await adminClient();
  const title=String(formData.get("title")||"").trim();
  const changes=pdfChanges(formData);
  const statement=String(formData.get("statement")||"").trim()||(changes.support_pdf_path?"Consulte os textos de apoio no PDF anexado.":"");
  const instructions=String(formData.get("instructions")||"").trim();
  const axisId=String(formData.get("axis_id")||"").trim()||null;
  const courseId=String(formData.get("course_id")||"").trim()||null;
  if(title.length<3||title.length>180||statement.length<10||statement.length>12000) return {error:"Informe o título e a proposta (ou anexe os textos de apoio em PDF)."};
  const {error}=await supabase.from("essay_prompts").insert({title,statement,instructions:instructions||null,axis_id:axisId,course_id:courseId,status:"published",archived_at:null,created_by:user.id,...changes});
  if(error) return {error:error.message};
  refreshThemes();
  return {error:null};
}

export async function saveThemePdfs(formData:FormData) {
  const {supabase}=await adminClient();
  const id=String(formData.get("id")||"").trim();
  const changes=pdfChanges(formData);
  if(!id||!Object.keys(changes).length) return {error:"Selecione um PDF para anexar, substituir ou remover."};
  const {data:previous,error:readError}=await supabase.from("essay_prompts").select("support_pdf_path,answer_sheet_pdf_path").eq("id",id).single();
  if(readError||!previous) return {error:"Tema não encontrado."};
  const {error}=await supabase.from("essay_prompts").update(changes).eq("id",id).select("id").single();
  if(error) return {error:error.message};
  const unused=pdfFields.map(([,key])=>key).filter(key=>key in changes&&previous[key]&&previous[key]!==changes[key]).map(key=>previous[key] as string);
  if(unused.length) await supabase.storage.from("essay-theme-pdfs").remove(unused);
  refreshThemes();
  return {error:null};
}

export async function publishThemeWeekly(themeId:string) {
  const {supabase,user}=await adminClient();
  const id=String(themeId||"").trim();
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return {error:"Tema inválido."};
  const {data:theme,error:themeError}=await supabase.from("essay_prompts").select("id,title,statement,status,course_id").eq("id",id).maybeSingle();
  if(themeError||!theme) return {error:themeError?.message||"Tema não encontrado."};
  if(theme.status!=="published") return {error:"Apenas temas publicados podem ser promovidos."};
  if(!theme.title||theme.title.length>180||!theme.statement||theme.statement.length>12000) return {error:"Confira o título e a proposta (até 12.000 caracteres)."};
  const now=new Date(),startsAt=now.toISOString(),endsAt=new Date(now.getTime()+7*24*60*60*1000).toISOString();
  // Match the student's ranking, including a newer general topic for a
  // specific course and any overlapping course topic for a global promotion.
  let query=supabase.from("dashboard_content").select("id,essay_prompt_id,title,body,course_id,pinned")
    .eq("content_type","weekly_topic").eq("published",true).lte("starts_at",startsAt)
    .or(`ends_at.is.null,ends_at.gt.${startsAt}`);
  if(theme.course_id) query=query.or(`course_id.is.null,course_id.eq.${theme.course_id}`);
  const {data:latest,error:latestError}=await query.order("pinned",{ascending:false}).order("starts_at",{ascending:false}).order("id").limit(1).maybeSingle();
  if(latestError) return {error:"Não foi possível verificar o tema em destaque: "+latestError.message};
  // Don't create another weekly publication just because the button was clicked twice.
  const matches=latest?.pinned&&latest.title===theme.title&&latest.body===theme.statement&&latest.course_id===theme.course_id;
  if(matches&&latest.essay_prompt_id===theme.id){
    refreshThemes();revalidatePath("/admin/conteudo");
    return {error:null};
  }
  if(matches&&!latest.essay_prompt_id){
    const {data,error}=await supabase.from("dashboard_content").update({essay_prompt_id:theme.id,starts_at:startsAt,ends_at:endsAt,updated_at:startsAt})
      .eq("id",latest.id).select("id").single();
    if(error) return {error:"Não foi possível vincular o tema: "+error.message};
    after(()=>dispatchDashboardNotices(data.id));
  }else{
    // Use the same authorized publication table as Temas e avisos. Preserve
    // all older publications and explicitly link the PDFs via the prompt ID.
    const {data,error}=await supabase.from("dashboard_content").insert({
      content_type:"weekly_topic",title:theme.title,body:theme.statement,course_id:theme.course_id,
      essay_prompt_id:theme.id,published:true,pinned:true,starts_at:startsAt,ends_at:endsAt,created_by:user.id
    }).select("id").single();
    if(error) return {error:"Não foi possível promover o tema: "+error.message};
    after(()=>dispatchDashboardNotices(data.id));
  }
  refreshThemes();
  revalidatePath("/admin/conteudo");
  return {error:null};
}

export async function archiveTheme(formData:FormData) {
  const {supabase}=await adminClient();
  const id=String(formData.get("id")||"").trim();
  if(!id) throw new Error("Tema inválido.");
  const {error}=await supabase.from("essay_prompts").update({status:"archived",archived_at:new Date().toISOString()}).eq("id",id);
  if(error) throw new Error(error.message);
  refreshThemes();
}
