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
