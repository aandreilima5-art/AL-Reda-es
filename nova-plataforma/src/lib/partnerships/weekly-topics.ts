import "server-only";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import type {WeeklyEssayTopic,WeeklyTopicMaterials} from "@/app/student/redacoes/essay-theme-fields";

// The shared RPCs enforce publication dates and normal access rules. Institutional
// accounts intentionally receive only platform-wide topics, never course-only ones.
export async function loadPartnerWeeklyTopics(){
 const supabase=await createSupabaseServerClient();
 const [topics,materials]=await Promise.all([
  supabase.rpc("list_student_weekly_essay_topics"),
  supabase.rpc("list_student_weekly_essay_topic_materials")
 ]);
 const byTopic=new Map<string,WeeklyTopicMaterials>(((materials.data||[]) as WeeklyTopicMaterials[]).map(m=>[m.topic_id,m]));
 return {
  topics:((topics.data||[]) as WeeklyEssayTopic[]).filter(t=>t.course_id===null).map(t=>({...t,materials:byTopic.get(t.id)})),
  topicsError:!!topics.error,materialsError:!!materials.error
 };
}
