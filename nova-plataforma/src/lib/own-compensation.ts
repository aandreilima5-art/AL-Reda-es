import "server-only";
import { getRequestUser } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function getOwnCompensation(){
  const user=await getRequestUser();
  if(!user)return null;
  const db=createSupabaseAdminClient();
  const {data,error}=await db.from("finance_people")
    .select("display_name,monthly_salary,has_productivity")
    .eq("profile_id",user.id).eq("is_active",true).neq("person_kind","partner").maybeSingle();
  if(error||!data)return null;
  return {name:String(data.display_name),fixed:Number(data.monthly_salary),productivity:Boolean(data.has_productivity)};
}
