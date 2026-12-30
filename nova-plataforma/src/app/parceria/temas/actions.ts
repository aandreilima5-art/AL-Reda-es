"use server";
import {redirect} from "next/navigation";
import {requirePartner,UUID} from "@/lib/partnerships/server";
import {revalidatePath} from "next/cache";
export async function saveTheme(form:FormData){
 const ctx=await requirePartner();if(!ctx.active||ctx.member.role!=="manager"||!ctx.institution.allow_partner_themes)throw Error("Sem permissão.");
 const title=String(form.get("title")||"").trim(),description=String(form.get("description")||"").trim(),classId=String(form.get("class_id")||""),dueDate=String(form.get("due_date")||""),themeId=String(form.get("theme_id")||"");
 if(title.length<3||title.length>160||description.length>5000||(classId&&!UUID.test(classId))||(themeId&&!UUID.test(themeId)))throw Error("Revise os campos.");
 const values={title,description,kind:String(form.get("kind")||"theme"),class_id:classId||null,due_date:dueDate||null,active:form.get("active")==="on"};
 const result=themeId?await ctx.db.from("partner_themes").update(values).eq("institution_id",ctx.institution.id).eq("id",themeId).select("id").single():await ctx.db.from("partner_themes").insert({...values,institution_id:ctx.institution.id});
 if(result.error)throw Error("Não foi possível registrar o tema.");
 revalidatePath("/parceria");redirect("/parceria/temas");
}
