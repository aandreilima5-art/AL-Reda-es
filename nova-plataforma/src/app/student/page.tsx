import type {EssayStreak} from "@/lib/essay-streak";
import { redirect } from "next/navigation";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";
import {getWorkspaceContext} from "@/lib/workspace-context";
import {addDays,dateKey,weekStart} from "@/lib/student-calendar/dates";
import {loadStudentCalendar} from "@/lib/student-calendar/load";
import {loadOwnEssayPerformance,loadOwnSimulationPerformance,pointsFromRuns} from "@/lib/academic-performance-server";
import type {Stats} from "@/lib/question-bank/types";
import StudentDashboardView,{type StudentDashboardProps} from "./dashboard-view";

type Enrollment = {
  id: string; course_id: string; status: string; starts_at: string; ends_at: string | null;
  courses: { id: string; title: string; slug: string; description: string | null; cover_path: string | null } | null;
};

export default async function StudentDashboardPage() {
  const supabase = await createSupabaseServerClient();
  const user=await getRequestUser();
  if (!user) redirect("/login");
  const access=await getWorkspaceContext(user.id);
  if(!access.hasProfile||access.role!=="student")redirect("/");
  const today=dateKey(),week=weekStart(today);
  const performancePromise=Promise.all([loadOwnEssayPerformance(supabase,user.id,18),loadOwnSimulationPerformance(supabase,user.id,null,18),supabase.rpc("qb_stats")]);
  const goalExpiry=access.mentorship?Promise.resolve(supabase.rpc("expire_overdue_mentorship_goals")):Promise.resolve();
  const calendarPromise=goalExpiry.then(()=>loadStudentCalendar(supabase,user.id,week,addDays(week,7),{dashboard:true}));
  const unreadNotifications=access.unread;
  // Only mentorship users need to update overdue goals before reading them.
  const mentorshipPromise=access.mentorship?(async()=>{
    await goalExpiry;
    return supabase.from("mentorship_enrollments").select("id,mentorship_goals(id,title,description,due_date,status,created_at)")
      .eq("student_id",user.id).eq("status","active").order("created_at",{ascending:false}).limit(1).maybeSingle();
  })():Promise.resolve({data:null});
  const [
    {data:rows,error},
    {data:latestEssayCorrection},
    {data:latestSimuladoCorrection},
    {data:mentorshipEnrollment},
    {data:latestMonitoringFeedback},
    {data:questionSubjects,error:questionSubjectsError},
    {count:pendingQuestions},
    {count:answeredQuestions},
    {data:dashboardPosts,error:dashboardError},
    {data:weeklyMaterials},
    {data:essayStreak}
  ]=await Promise.all([
    supabase.from("course_enrollments")
      .select("id,course_id,status,starts_at,ends_at,courses(id,title,slug,description,cover_path)")
      .eq("student_id",user.id).eq("status","active").order("created_at",{ascending:false}),
    supabase.from("essay_corrections")
      .select("id,score,general_feedback,completed_at,rubric_snapshot,essays!inner(id,title,student_id)")
      .eq("status","completed").eq("essays.student_id",user.id).not("score","is",null)
      .order("completed_at",{ascending:false}).limit(1).maybeSingle(),
    supabase.from("accompaniment_bookings").select("id,status,monitor_feedback,score,corrected_file_path,created_at")
      .eq("student_id",user.id).eq("status","completed").not("monitor_feedback","is",null)
      .order("created_at",{ascending:false}).limit(1).maybeSingle(),
    mentorshipPromise,
    supabase.from("essay_monitoring_feedback").select("booking_id,title,score,score_max,feedback,improvements,next_steps,published_at,rubric_snapshot,criterion_scores")
      .eq("student_id",user.id).eq("published",true).not("score","is",null).order("published_at",{ascending:false}).limit(1).maybeSingle(),
    supabase.rpc("list_general_question_subjects"),
    supabase.from("student_general_questions").select("id",{count:"exact",head:true}).eq("student_id",user.id).eq("status","pending"),
    supabase.from("student_general_questions").select("id",{count:"exact",head:true}).eq("student_id",user.id).eq("status","answered"),
    supabase.from("dashboard_content").select("id,content_type,title,body,pinned,starts_at,course_id")
      .eq("published",true).order("pinned",{ascending:false}).order("starts_at",{ascending:false}).order("id"),
    supabase.rpc("list_student_weekly_essay_topic_materials"),
    supabase.rpc("my_essay_streak")
  ]);
  const canAccessMentorship=access.mentorship||!!mentorshipEnrollment;
  const availableQuestionSubjects=(questionSubjects||[]) as {id:string;name:string}[];
  const latestGoals=[...((mentorshipEnrollment as any)?.mentorship_goals||[])]
    .sort((a:any,b:any)=>new Date(b.created_at||0).getTime()-new Date(a.created_at||0).getTime()).slice(0,4);
  const posts = dashboardPosts || [];
  const weeklyTopic = posts.find(post => post.content_type === "weekly_topic");
  const currentMaterials=(weeklyMaterials||[] as {topic_id:string;prompt_id:string;support_pdf_name:string|null;answer_sheet_pdf_name:string|null}[]).find((m:{topic_id:string})=>m.topic_id===weeklyTopic?.id);
  const announcements = posts.filter(post => post.content_type === "announcement");
  const now = Date.now();
  const enrollments = ((rows || []) as unknown as Enrollment[]).filter(item =>
    new Date(item.starts_at).getTime() <= now && (!item.ends_at || new Date(item.ends_at).getTime() > now)
  );
  const name = access.name?.trim() || "Estudante";
  const [calendar,[essayPerformance,simPerformance,questionStats]]=await Promise.all([calendarPromise,performancePromise]);
  const courses=enrollments.filter(item=>!!item.courses).map(item=>({
    id:item.id,courseId:item.course_id,title:item.courses!.title,description:item.courses!.description,
    coverUrl:item.courses!.cover_path?supabase.storage.from("platform-visuals").getPublicUrl(item.courses!.cover_path).data.publicUrl:null,
    startsAt:item.starts_at
  }));
  const normalCorrection=latestEssayCorrection as StudentDashboardProps["essay"];
  const monitoringCorrection:StudentDashboardProps["essay"]=latestMonitoringFeedback?{
    source:"monitoring",score:latestMonitoringFeedback.score,score_max:latestMonitoringFeedback.score_max,rubric_snapshot:latestMonitoringFeedback.rubric_snapshot,criterion_scores:latestMonitoringFeedback.criterion_scores,
    general_feedback:latestMonitoringFeedback.feedback,improvements:latestMonitoringFeedback.improvements,next_steps:latestMonitoringFeedback.next_steps,
    completed_at:latestMonitoringFeedback.published_at,essays:{title:latestMonitoringFeedback.title||"Monitoria de redação"},
    href:"/student/redacoes/monitoria/"+latestMonitoringFeedback.booking_id
  }:null;
  const latestCorrection=monitoringCorrection&&(!normalCorrection||(Date.parse(monitoringCorrection.completed_at||"")||0)>=(Date.parse(normalCorrection.completed_at||"")||0))?monitoringCorrection:normalCorrection;
  return <StudentDashboardView name={name} unreadNotifications={unreadNotifications} canAccessMentorship={canAccessMentorship}
    monitorAccess={access.monitor} essayStreak={essayStreak as EssayStreak|null}
    essay={latestCorrection} simulation={latestSimuladoCorrection} performance={[{label:"Redações",points:essayPerformance.points},{label:"Conferências de gabarito",points:simPerformance.cards},{label:"Simulados e listas digitais",points:pointsFromRuns(questionStats.error?null:questionStats.data as Stats|null,18)},{label:"Diagnósticos do monitor",points:simPerformance.meetings}]} performanceError={essayPerformance.error||simPerformance.error||!!questionStats.error}
    goals={latestGoals} weeklyTopic={weeklyTopic||null} materials={currentMaterials||null}
    announcements={announcements} dashboardError={!!dashboardError} courses={courses}
    coursesError={error?.message||null} calendar={calendar} today={today}
    subjects={availableQuestionSubjects} subjectsError={!!questionSubjectsError}
    pendingQuestions={pendingQuestions} answeredQuestions={answeredQuestions}/>;
}
