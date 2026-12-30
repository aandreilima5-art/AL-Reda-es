"use server";
import {redirect} from "next/navigation";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
import {getRequestUser} from "@/lib/supabase/server";
import {UUID} from "@/lib/partnerships/server";
import {revalidatePath} from "next/cache";
export async function acceptInvite(form:FormData){
 const token=String(form.get("token")||"");if(!UUID.test(token))redirect("/login");
 const user=await getRequestUser();if(!user)redirect("/login?next="+encodeURIComponent("/parceria/convite/"+token));
 if(!user.email_confirmed_at)redirect("/parceria/convite/"+token+"?error=confirmacao");
 const db=createSupabaseAdminClient();
 const {error}=await db.rpc("partner_redeem_invite",{p_token:token,p_user:user.id});
 if(error)redirect("/parceria/convite/"+token+"?error=acesso");
 revalidatePath("/","layout");redirect("/parceria");
}
