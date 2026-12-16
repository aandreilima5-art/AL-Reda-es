"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

async function requireStudent() {
 const supabase=await createSupabaseServerClient();
 const {data:{user}}=await supabase.auth.getUser();
 if(!user) redirect("/login");
 const {data:profile}=await supabase.from("profiles").select("role").eq("id",user.id).single();
 if(profile?.role!=="student") throw new Error("Acesso não autorizado.");
 return {supabase,user};
}
export async function markNotificationRead(formData:FormData) {
 const {supabase,user}=await requireStudent();
 const id=String(formData.get("id")||"");
 const {error}=await supabase.from("user_notifications").update({read_at:new Date().toISOString()}).eq("id",id).eq("user_id",user.id);
 if(error) throw new Error(error.message);
 revalidatePath("/student/notificacoes");
}
export async function markAllNotificationsRead() {
 const {supabase,user}=await requireStudent();
 const {error}=await supabase.from("user_notifications").update({read_at:new Date().toISOString()}).eq("user_id",user.id).is("read_at",null);
 if(error) throw new Error(error.message);
 revalidatePath("/student/notificacoes");
}
