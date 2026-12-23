"use server";
import {redirect} from "next/navigation";
import {revalidatePath} from "next/cache";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {scheduleProfessionalNotificationDelivery} from "@/lib/notifications/delivery";
export async function sendConversationMessage(fd:FormData){
 const s=await createSupabaseServerClient();
 const {data:{user}}=await s.auth.getUser();if(!user)redirect("/login");
 const id=String(fd.get("conversation_id")||"");
 const message=String(fd.get("message")||"").trim();
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))redirect("/mensagens?error=unavailable");
 const url="/mensagens?thread="+id;
 if(!message||message.length>2000)redirect(url+"&error=invalid");
 const {error}=await s.rpc("send_professional_message",{target_conversation:id,message_text:message});
 if(error)redirect(url+"&error=unavailable");
 scheduleProfessionalNotificationDelivery();
 revalidatePath("/mensagens");
 redirect(url+"#latest");
}
