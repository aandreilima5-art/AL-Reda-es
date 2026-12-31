"use server";
import {createSupabaseServerClient,getRequestUser} from "@/lib/supabase/server";
import {redirect} from "next/navigation";
import {revalidatePath} from "next/cache";
const root="/profissional/listas";
async function client(){const s=await createSupabaseServerClient();if(!await getRequestUser())redirect("/login");return s;}
function done(error?:string,subject?:string){revalidatePath(root);revalidatePath("/student/questoes");const q=new URLSearchParams();if(subject)q.set("disciplina",subject);if(error)q.set("erro",error.slice(0,250));else q.set("ok","1");redirect(root+"?"+q.toString())}
export async function createList(fd:FormData){
 const s=await client();const subject=String(fd.get("subject_id")||"");
 const r=await s.rpc("save_exercise_list",{p_title:String(fd.get("title")||""),p_subject:subject,p_ids:fd.getAll("question").map(String)});
 done(r.error?.message,subject);
}
export async function assignList(fd:FormData){
 const s=await client();const subject=String(fd.get("subject_id")||"");
 const r=await s.rpc("assign_exercise_list",{p_list:String(fd.get("list_id")||""),p_students:fd.getAll("student").map(String),p_due:String(fd.get("due")||"")||null});
 done(r.error?.message,subject);
}
