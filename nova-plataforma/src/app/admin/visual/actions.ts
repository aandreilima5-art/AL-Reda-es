"use server";
import { revalidatePath } from "next/cache";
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
