"use server";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {redirect} from "next/navigation";
import {revalidatePath} from "next/cache";
export async function saveRoom(fd:FormData){
 const s=await createSupabaseServerClient();const {data:{user}}=await s.auth.getUser();if(!user)redirect("/login");
 const service=String(fd.get("service")||"");
 const input=String(fd.get("meeting_url")||"").trim();
 let link="";
 if(input){
  try{const u=new URL(input);if(u.protocol!=="https:"||u.host!=="meet.google.com"||u.username||u.password||!/^\/[a-z]{3}-[a-z]{4}-[a-z]{3}\/?$/i.test(u.pathname))throw new Error();link="https://meet.google.com"+u.pathname.toLowerCase().replace(/\/$/,"");}catch{throw new Error("Informe um link válido de reunião do Google Meet.");}
 }
 const {error}=await s.rpc("save_professional_room",{target_service:service,target_url:link});
 if(error)throw new Error(error.message);
 for(const p of ["/profissional/salas","/mentor","/corrector/monitoria","/acompanhamento-monitor","/professor","/student/mentoria","/student/monitoria","/student/acompanhamento","/student/aulas"])revalidatePath(p);
 redirect("/profissional/salas?saved=1");
}
