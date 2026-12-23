import { createSupabaseServerClient } from "@/lib/supabase/server";
import PlatformSidebarClient from "@/components/platform-sidebar-client";

import {buildNavigation,workspaceHomes,type NavigationAccess} from "@/lib/platform-navigation";

export default async function PlatformSidebar({ children }: { children: React.ReactNode }) {
  const supabase = await createSupabaseServerClient();

  // The middleware validates the request session. Reuse the local session here
  // instead of making a second auth network request for the global sidebar.
  const { data: { session } } = await supabase.auth.getSession();
  const user = session?.user ?? null;

  if (!user) {
    const access:NavigationAccess={role:"guest",corrector:false,monitor:false,interactive:false,instructor:false,teacher:false,mentor:false,mentorship:false,support:false,unread:0};
    const groups=buildNavigation(access);
    return <PlatformSidebarClient name="Visitante" role="guest" groups={groups} homeAreas={workspaceHomes(access)}>{children}</PlatformSidebarClient>;
  }

  // Fetch profile and all optional permissions concurrently: no serial request waterfall.
  const [
    { data: profile },
    { data: corrector },
    { data: monitor },
    { data: instructor },
    { data: privateTeacher },
    { data: mentorAccess },
    { data: mentorshipAccessRows },
    { data: mentorshipCreditRows },
    { data: interactiveMonitor },
    { data: supportAccess },
    {count:unreadNotifications}
  ] = await Promise.all([
    supabase.from("profiles").select("full_name,role").eq("id", user.id).maybeSingle(),
    supabase.from("corrector_profiles").select("is_enabled").eq("profile_id", user.id).maybeSingle(),
    supabase.from("accompaniment_monitor_profiles").select("is_enabled").eq("profile_id", user.id).maybeSingle(),
    supabase.from("course_instructors").select("course_id").eq("instructor_id", user.id).eq("active", true).limit(1),
    supabase.from("private_teacher_profiles").select("is_enabled").eq("profile_id", user.id).maybeSingle(),
    supabase.from("mentor_profiles").select("is_enabled").eq("profile_id", user.id).maybeSingle(),
    supabase.from("mentorship_enrollments").select("id").eq("student_id", user.id).limit(1),
    supabase.from("mentorship_credit_transactions").select("amount_delta").eq("student_id", user.id),
    supabase.from("interactive_monitor_profiles").select("is_enabled").eq("profile_id",user.id).maybeSingle(),
    supabase.from("support_agent_departments").select("department").eq("profile_id",user.id).limit(1),
    supabase.from("user_notifications").select("id",{count:"exact",head:true}).eq("user_id",user.id).eq("in_app_visible",true).is("read_at",null)
  ]);

  const role = profile?.role || "student";
  const name = profile?.full_name?.trim() || user.email?.split("@")[0] || "Minha conta";
  const correctorEnabled = corrector?.is_enabled === true;
  const monitorEnabled = monitor?.is_enabled === true;
  const interactiveMonitorEnabled = interactiveMonitor?.is_enabled === true;
  const instructorEnabled = (instructor?.length ?? 0) > 0;
  const privateTeacherEnabled = privateTeacher?.is_enabled === true;
  const mentorEnabled = mentorAccess?.is_enabled === true;
  const mentorshipCreditBalance = (mentorshipCreditRows || []).reduce((sum, row) => sum + Number(row.amount_delta || 0), 0);
  // A student gains access after the first mentorship purchase and keeps it even after spending all credits.
  const studentHasMentorshipAccess = (mentorshipAccessRows || []).length > 0 || mentorshipCreditBalance > 0;

  const access:NavigationAccess={role,corrector:correctorEnabled,monitor:monitorEnabled,interactive:interactiveMonitorEnabled,instructor:instructorEnabled,teacher:privateTeacherEnabled,mentor:mentorEnabled,mentorship:studentHasMentorshipAccess,support:!!supportAccess?.length,unread:unreadNotifications||0};
  const groups=buildNavigation(access);
  return <PlatformSidebarClient name={name} role={role} groups={groups} homeAreas={workspaceHomes(access)} accountKey={user.id}>{children}</PlatformSidebarClient>;
}
