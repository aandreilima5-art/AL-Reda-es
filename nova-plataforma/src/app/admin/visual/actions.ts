"use server";
import { revalidatePath, revalidateTag } from "next/cache";
import {getEditorAdmin} from "@/lib/platform-design-admin";
import {validatePalettes} from "@/lib/platform-palette";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
async function requireAdmin() {
 const supabase=await createSupabaseServerClient();
 const {data:{user}}=await supabase.auth.getUser();
 if(!user) redirect("/login");
 const {data:profile}=await supabase.from("profiles").select("role").eq("id",user.id).single();
 if(profile?.role!=="admin") throw new Error("Apenas administradores podem alterar a identidade visual.");
 return supabase;
}
export async function saveGlobalBackground(formData:FormData) {
 const supabase=await requireAdmin(); const file=formData.get("background");
 if(!(file instanceof File)||!file.size) throw new Error("Selecione uma imagem.");
 if(!["image/jpeg","image/png","image/webp"].includes(file.type)) throw new Error("Use JPG, PNG ou WEBP.");
 if(file.size>8*1024*1024) throw new Error("A imagem deve ter no máximo 8 MB.");
 const ext=file.type==="image/png"?"png":file.type==="image/webp"?"webp":"jpg";
 const path=`background/${crypto.randomUUID()}.${ext}`;
 const {error:uploadError}=await supabase.storage.from("platform-visuals").upload(path,file,{contentType:file.type,cacheControl:"3600",upsert:false});
 if(uploadError) throw new Error(uploadError.message);
 const {error}=await supabase.from("platform_visual_settings").update({background_path:path,updated_at:new Date().toISOString()}).eq("id",true);
 if(error){await supabase.storage.from("platform-visuals").remove([path]);throw new Error(error.message);}
 revalidatePath("/", "layout"); revalidatePath("/admin/visual"); redirect("/admin/visual?saved=1");
}
export async function removeGlobalBackground() {
 const supabase=await requireAdmin();
 const {data}=await supabase.from("platform_visual_settings").select("background_path").eq("id",true).maybeSingle();
 const {error}=await supabase.from("platform_visual_settings").update({background_path:null,updated_at:new Date().toISOString()}).eq("id",true);
 if(error) throw new Error(error.message);
 if(data?.background_path) await supabase.storage.from("platform-visuals").remove([data.background_path]);
 revalidatePath("/", "layout"); revalidatePath("/admin/visual"); redirect("/admin/visual?removed=1");
}


export async function savePlatformPalette(raw:unknown,revision:string){
 const admin=await getEditorAdmin();if(admin.status!==200)return {error:admin.error};
 try{
  const palette=validatePalettes(raw);
  const {data,error}=await admin.db.from("platform_brand_content").select("config,updated_at").eq("brand","redacao").single();
  if(error||!data)return {error:"Não foi possível consultar a aparência publicada."};
  if(data.updated_at!==revision)return {error:"Outra edição alterou a identidade enquanto você estava editando. Recarregue a página antes de publicar."};
  const {data:saved,error:saveError}=await admin.db.from("platform_brand_content").update({config:{...data.config,palette}}).eq("brand","redacao").eq("updated_at",revision).select("updated_at").maybeSingle();
  if(saveError||!saved)return {error:"Não foi possível publicar as cores. Confira sua sessão e tente novamente."};
  revalidateTag("platform-public-design");revalidatePath("/","layout");
  return {ok:true};
 }catch(e){return {error:e instanceof Error?e.message:"Não foi possível validar as cores."};}
}
