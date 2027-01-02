"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";

const idPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function saveCourseSubject(fd:FormData){
 const s=await createSupabaseServerClient(); const user=await getRequestUser();if(!user)redirect("/login");
 const course=String(fd.get("course_id")||""),id=String(fd.get("subject_id")||"");
 if(!idPattern.test(course)||(id&&!idPattern.test(id)))throw new Error("Disciplina ou curso inválido.");
 const title=String(fd.get("title")||"").trim(),area=String(fd.get("area")||"").trim(),description=String(fd.get("description")||"").trim(),color=String(fd.get("color")||"#367A84"),sort=Number(fd.get("sort_order")||0),status=String(fd.get("status")||"published"),bank=String(fd.get("bank_subject_id")||"")||null;
 if(!title||title.length>160||area.length>100||description.length>2000||!/^#[0-9a-f]{6}$/i.test(color)||!Number.isInteger(sort)||sort<0||!["draft","published","archived"].includes(status)||(bank&&!idPattern.test(bank)))throw new Error("Revise os dados da disciplina.");
 const data={course_id:course,title,area,description,color,sort_order:sort,status,bank_subject_id:bank};
 const r=id?await s.from("course_subjects").update(data).eq("id",id).eq("course_id",course).select("id").single():await s.from("course_subjects").insert(data).select("id").single();
 if(r.error||!r.data)throw new Error("Não foi possível salvar a disciplina: "+(r.error?.message||"sem permissão"));
 revalidatePath("/admin/cursos/"+course);revalidatePath("/instructor/cursos/"+course);revalidatePath("/student/cursos/"+course);
}

export async function saveInstructorSubjectScope(fd:FormData){
 const s=await createSupabaseServerClient(); const user=await getRequestUser();if(!user)redirect("/login");
 const course=String(fd.get("course_id")||""),instructor=String(fd.get("instructor_id")||"");
 if(!idPattern.test(course)||!idPattern.test(instructor))throw new Error("Vínculo inválido.");
 const ids=fd.getAll("scope_subject").map(String);
 // Atomic RPC prevents temporarily restoring broader access.
 const {error}=await s.rpc("save_course_instructor_subject_scope",{p_course:course,p_instructor:instructor,p_only:fd.get("subject_only")==="on",p_subjects:ids});
 if(error)throw new Error(error.message);
 revalidatePath("/admin/cursos/"+course);revalidatePath("/instructor/cursos/"+course);
}

// Explicit administrative classification; never infer the subject of legacy
// content. Linked lesson resources continue to follow their module.
export async function assignGeneralCourseModules(fd:FormData){
 const s=await createSupabaseServerClient(),user=await getRequestUser();
 if(!user)redirect("/login");
 const {data:profile}=await s.from("profiles").select("role").eq("id",user.id).maybeSingle();
 if(profile?.role!=="admin")throw new Error("Ação exclusiva da administração.");
 const course=String(fd.get("course_id")||""),subject=String(fd.get("subject_id")||"");
 const ids=[...new Set(fd.getAll("module_id").map(String))];
 if(!idPattern.test(course)||!idPattern.test(subject)||!ids.length||ids.length>200||ids.some(id=>!idPattern.test(id)))throw new Error("Selecione uma disciplina e os módulos que deseja mover.");
 const {data:target,error:targetError}=await s.from("course_subjects").select("id").eq("course_id",course).eq("id",subject).eq("status","published").maybeSingle();
 if(targetError||!target)throw new Error("A disciplina precisa estar publicada neste curso.");
 const {data:rows,error:readError}=await s.from("course_modules").select("id").eq("course_id",course).is("subject_id",null).in("id",ids);
 if(readError||rows?.length!==ids.length)throw new Error("Um módulo não pertence ao conteúdo geral deste curso. Atualize a página.");
 const {data:updated,error}=await s.from("course_modules").update({subject_id:subject}).eq("course_id",course).is("subject_id",null).in("id",ids).select("id");
 if(error)throw new Error("Não foi possível classificar os módulos: "+error.message);
 revalidatePath("/admin/cursos/"+course);revalidatePath("/instructor/cursos/"+course);revalidatePath("/student/cursos/"+course);
 if(updated?.length!==ids.length)throw new Error("Alguns módulos foram alterados simultaneamente. Atualize a página e confira a classificação.");
}
