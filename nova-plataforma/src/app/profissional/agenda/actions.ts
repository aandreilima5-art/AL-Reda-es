"use server";
import {revalidatePath} from "next/cache";
import {redirect} from "next/navigation";
import {createSupabaseServerClient,getRequestUser} from "@/lib/supabase/server";

const root="/profissional/agenda";
function finish(message:string,success:boolean){for(const p of [root,"/mentor/agenda","/corrector/monitoria","/acompanhamento-monitor","/student/mentoria","/student/monitoria","/student/acompanhamento","/student/monitoria-individual"])revalidatePath(p);redirect(root+"?"+(success?"ok":"erro")+"="+encodeURIComponent(message));}
function date(value:FormDataEntryValue|null){
 const str=String(value||"");if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(str))return null;
 const n=new Date(str+":00-03:00");return Number.isFinite(n.getTime())?n.toISOString():null;
}
export async function saveAgendaTime(form:FormData){
 const user=await getRequestUser();if(!user)redirect("/login");
 const s=await createSupabaseServerClient(),start=date(form.get("start")),service=String(form.get("service")||"");
 if(!start)finish("Informe uma data e horário válidos.",false);
 let error:{message:string}|null=null;
 if(service==="bloqueio"){
  const end=date(form.get("end"));if(!end)finish("Informe o término do bloqueio.",false);
  ({error}=await s.rpc("save_professional_agenda_block",{p_from:start,p_to:end,p_label:String(form.get("label")||"Compromisso pessoal").slice(0,100)}));
 }else if(service==="redacao")({error}=await s.rpc("corrector_set_monitoring_slot",{slot_start:start,make_available:true}));
 else if(service==="simulado")({error}=await s.rpc("monitor_set_accompaniment_slot",{slot_start:start,make_available:true}));
 else finish("Modalidade indisponível.",false);
 finish(error?.message||"Agenda atualizada.",!error);
}
export async function removeAgendaBlock(form:FormData){
 const user=await getRequestUser();if(!user)redirect("/login");
 const s=await createSupabaseServerClient(),id=String(form.get("id")||"");
 const {error}=await s.rpc("remove_professional_agenda_block",{p_id:id});finish(error?.message||"Bloqueio removido.",!error);
}
