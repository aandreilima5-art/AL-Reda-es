import "server-only";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
import type {Attempt} from "./simulado-evolution";
// Internal helper. Call only after verifying access to this specific student's
// booking, submitted card, or pedagogical profile scope on the server.
export async function getSimuladoHistory(studentId:string,before?:string,exclude?:{bookingId?:string;resultId?:string}):Promise<{attempts:Attempt[];error:boolean}>{
 const admin=createSupabaseAdminClient(),limit=30;
 let a=admin.from("simulado_auto_submissions").select("id,exam_id,exam_title,question_count,correct_count,annulled_count,groups,created_at").eq("student_id",studentId);
 let b=admin.from("simulado_diagnostics").select("booking_id,exam_id,exam_title,question_count,correct_count,annulled_count,groups,updated_at,accompaniment_bookings!inner(status)").eq("student_id",studentId).neq("accompaniment_bookings.status","cancelled");
 if(before){a=a.lt("created_at",before);b=b.lt("updated_at",before);}
 if(exclude?.resultId)a=a.neq("id",exclude.resultId);
 if(exclude?.bookingId)b=b.neq("booking_id",exclude.bookingId);
 const [auto,manual]=await Promise.all([a.order("created_at",{ascending:false}).order("id").limit(limit),b.order("updated_at",{ascending:false}).order("booking_id").limit(limit)]);
 if(auto.error||manual.error)return {attempts:[],error:true};
 const attempts:Attempt[]=[...(auto.data||[]).map(r=>({...r,id:"card:"+r.id,date:r.created_at,source:"cartão" as const})),...(manual.data||[]).map(r=>({...r,id:"booking:"+r.booking_id,date:r.updated_at,source:"atendimento" as const}))].filter(r=>Array.isArray(r.groups)&&r.question_count>r.annulled_count).sort((x,y)=>Date.parse(y.date)-Date.parse(x.date)||x.id.localeCompare(y.id)).slice(0,limit);
 return {attempts,error:false};
}
