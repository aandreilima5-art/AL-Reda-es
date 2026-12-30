"use server";
import {getPartnerMember} from "@/lib/partnerships/server";
import {scheduleProfessionalNotificationDelivery} from "@/lib/notifications/delivery";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {redirect} from "next/navigation";
import {revalidatePath} from "next/cache";
const pages:Record<string,string>={essay:"/student/monitoria",simulado:"/student/acompanhamento",mentorship:"/student/mentoria",request:"/student/mentoria",lesson:"/student/aulas"};
export async function changeStudentBooking(fd:FormData){
 const s=await createSupabaseServerClient();const {data:{user}}=await s.auth.getUser();if(!user)redirect("/login");
 const service=String(fd.get("service")||"");const id=String(fd.get("booking_id")||"");const next=String(fd.get("new_slot")||"").trim();const move=fd.get("operation")==="reschedule";
 const partner=await getPartnerMember(user.id);if(partner&&service!=="essay")throw new Error("Serviço não contratado pela instituição.");
 if(!pages[service]||!id||(move&&!next))throw new Error("Confira o agendamento e o novo horário.");
 let result;
 if(service==="essay")result=await s.rpc("student_change_monitoring_booking",{target_slot_id:id,new_slot_id:move?next:null});
 else if(service==="simulado")result=await s.rpc("student_change_accompaniment_booking",{target_booking:id,new_slot_id:move?next:null});
 else if(service==="mentorship"||service==="request")result=await s.rpc("student_change_mentorship_booking",{target_id:id,is_request:service==="request",new_start:move?next:null});
 else {
  const start=move?new Date(next+":00-03:00"):null;
  if(start&&Number.isNaN(start.getTime()))throw new Error("Informe uma data válida.");
  result=await s.rpc("student_change_lesson_request",{target_id:id,new_start:start?.toISOString()||null});
 }
 if(result.error)throw new Error(result.error.message);
 scheduleProfessionalNotificationDelivery();
 revalidatePath("/parceria","layout");
 for(const path of ["/student","/student/calendario","/student/planos-creditos","/student/historico",pages[service],"/corrector/monitoria","/mentor","/mentor/agenda","/acompanhamento-monitor","/professor"])revalidatePath(path);
}

