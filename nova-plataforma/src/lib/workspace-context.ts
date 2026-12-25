import "server-only";
import { cache } from "react";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";
import type { NavigationAccess } from "@/lib/platform-navigation";

export type WorkspaceContext=NavigationAccess & {name:string|null;hasProfile:boolean;correctorAvailable:boolean};

// Request-local only: permissions and balances are never shared between users
// or cached across requests. All authorization in pages and mutations remains.
export const getWorkspaceContext=cache(async (userId:string):Promise<WorkspaceContext>=>{
  const s=await createSupabaseServerClient();
  const user=await getRequestUser();
  if(!user||user.id!==userId)throw new Error("Sessão inválida.");
  const {data,error}=await s.rpc("get_my_workspace_context");
  if(!error&&data&&typeof data==="object"&&!Array.isArray(data))return data as WorkspaceContext;
  // Compatible with installations where the optimization migration is not yet applied.
  const [profile,corrector,monitor,instructor,teacher,mentor,enrollment,credits,interactive,support,notifications]=await Promise.all([
    s.from("profiles").select("full_name,role").eq("id",userId).maybeSingle(),
    s.from("corrector_profiles").select("is_enabled,is_available").eq("profile_id",userId).maybeSingle(),
    s.from("accompaniment_monitor_profiles").select("is_enabled").eq("profile_id",userId).maybeSingle(),
    s.from("course_instructors").select("course_id").eq("instructor_id",userId).eq("active",true).limit(1),
    s.from("private_teacher_profiles").select("is_enabled").eq("profile_id",userId).maybeSingle(),
    s.from("mentor_profiles").select("is_enabled").eq("profile_id",userId).maybeSingle(),
    s.from("mentorship_enrollments").select("id").eq("student_id",userId).limit(1),
    s.from("mentorship_credit_transactions").select("amount_delta").eq("student_id",userId),
    s.from("interactive_monitor_profiles").select("is_enabled").eq("profile_id",userId).maybeSingle(),
    s.from("support_agent_departments").select("department").eq("profile_id",userId).limit(1),
    s.from("user_notifications").select("id",{count:"exact",head:true}).eq("user_id",userId).eq("in_app_visible",true).is("read_at",null)
  ]);
  return {name:profile.data?.full_name??null,hasProfile:!!profile.data,role:profile.data?.role||"student",
    corrector:corrector.data?.is_enabled===true,correctorAvailable:corrector.data?.is_available===true,
    monitor:monitor.data?.is_enabled===true,interactive:interactive.data?.is_enabled===true,
    instructor:!!instructor.data?.length,teacher:teacher.data?.is_enabled===true,mentor:mentor.data?.is_enabled===true,
    mentorship:!!enrollment.data?.length||(credits.data||[]).reduce((sum,row)=>sum+Number(row.amount_delta||0),0)>0,
    support:!!support.data?.length,unread:notifications.count||0};
});
