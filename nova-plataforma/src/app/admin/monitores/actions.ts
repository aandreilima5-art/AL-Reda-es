"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { isMonitoriaArea,safeHttps } from "@/lib/monitoria/areas";
import { createSupabaseServerClient } from "@/lib/supabase/server";

async function requireAdmin() {
  const s=await createSupabaseServerClient();
  const {data:{user}}=await s.auth.getUser();
  if (!user) redirect("/login");
  const {data:profile}=await s.from("profiles").select("role").eq("id",user.id).maybeSingle();
  if (profile?.role!=="admin") redirect("/");
  return s;
}
function finish(id:string,error:boolean) {
  revalidatePath("/admin/monitores");revalidatePath("/monitoria-interativa");revalidatePath("/student/monitoria-interativa");
  redirect("/admin/monitores?profile="+encodeURIComponent(id)+"&"+(error?"error=1":"saved=1"));
}
export async function setMonitorAccess(form:FormData) {
  const s=await requireAdmin(), id=String(form.get("profile_id")||"");
  const {error}=await s.rpc("set_interactive_monitor_access",{target_id:id,enabled:form.get("enabled")==="on",subject_ids:[...new Set(form.getAll("subject_ids").map(String))]});
  finish(id,!!error);
}
export async function adminSaveSchedule(form:FormData) {
  const s=await requireAdmin(),id=String(form.get("profile_id")||"");
  const meeting=String(form.get("meeting_url")||"").trim();
  if(meeting&&!safeHttps(meeting))finish(id,true);
  const {error}=await s.rpc("save_interactive_module_schedule",{
    target_id:id,discipline_id:String(form.get("subject_id")||""),day_of_week:Number(form.get("weekday")),
    local_time:String(form.get("starts_local")||""),minutes:Number(form.get("duration_minutes")),
    session_title:String(form.get("title")||"").trim(),enabled:form.get("is_active")==="on",link_url:meeting
  });
  finish(id,!!error);
}

export async function setSubjectArea(form:FormData) {
 const s=await requireAdmin(),id=String(form.get("profile_id")||""),discipline=String(form.get("subject_id")||""),area=String(form.get("area")||"");
 if(!discipline||!isMonitoriaArea(area))finish(id,true);
 const {error}=await s.rpc("set_interactive_subject_area",{discipline_id:discipline,area_code:area});
 finish(id,!!error);
}
