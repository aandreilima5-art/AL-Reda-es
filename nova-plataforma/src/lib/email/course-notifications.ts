import "server-only";
import { after } from "next/server";
import { randomUUID } from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { processNotificationQueue } from "@/lib/notifications/delivery";

type CourseNotice = { courseId:string; title:string; description?:string|null; kind:"aula"|"material"|"módulo"|"aula ao vivo" };
export async function sendCoursePublicationNotice(notice:CourseNotice) {
  try {
    const db=createSupabaseAdminClient();
    const {data:course,error:courseError}=await db.from("courses").select("title").eq("id",notice.courseId).maybeSingle();
    if(courseError) throw courseError;
    const eventKey="course:"+randomUUID();
    const {error}=await db.rpc("enqueue_course_notice",{target_course:notice.courseId,target_event:eventKey,
      notice_title:"Novo conteúdo: "+notice.title,notice_body:"Um novo conteúdo ("+notice.kind+") foi publicado em "+(course?.title||"seu curso")+"."+(notice.description?" "+notice.description:"")});
    if(error) throw error;
    after(async()=>{try{await processNotificationQueue(eventKey,20);}catch(error){console.error("[notifications] Course queue",error);}});
  }catch(error){console.error("[notifications] Course publication",error);}
}
