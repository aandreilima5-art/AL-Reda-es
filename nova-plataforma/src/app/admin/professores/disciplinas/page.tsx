import { getRequestRoleProfile } from "@/lib/workspace-context";
import Link from "next/link";
import {redirect} from "next/navigation";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";
import {createPrivateLessonSubject,linkTeacherSubject,unlinkTeacherSubject} from "./actions";

export default async function PrivateLessonSubjectsPage({searchParams}:{searchParams:Promise<{saved?:string;error?:string}>}){
 const params=await searchParams; const s=await createSupabaseServerClient(); const user=await getRequestUser(); if(!user)redirect("/login");
 const admin=await getRequestRoleProfile(user.id); if(admin?.role!=="admin")redirect("/");
 const [{data:subjects,error:subjectError},{data:teachers,error:teacherError},{data:links}]=await Promise.all([
  s.from("private_lesson_subjects").select("id,name,is_active,display_order").order("display_order").order("name"),
  s.from("private_teacher_profiles").select("profile_id").eq("is_enabled",true),
  s.from("private_lesson_teacher_subjects").select("teacher_id,subject_id,is_active")
 ]);
 const ids=(teachers||[]).map(t=>t.profile_id);
 const {data:profiles}=ids.length?await s.from("profiles").select("id,full_name").in("id",ids).order("full_name"):{data:[] as any[]};
 const names=new Map((profiles||[]).map(p=>[p.id,p.full_name||"Professor sem nome"]));
 const activeLinks=(links||[]).filter(x=>x.is_active);
 return <main className="min-h-screen bg-[#f5f6f1] px-5 py-10 text-[#20382d]"><div className="mx-auto max-w-5xl">
 <Link href="/admin" className="text-sm font-semibold text-[#26745a]">← Administração</Link>
 <div data-rsa-page-title="cluster"><p className="mt-7 text-xs font-bold uppercase tracking-[.2em] text-[#668173]">Aulas particulares</p><h1 className="mt-2 text-3xl font-semibold text-[#173f33]">Disciplinas e professores</h1>
 <p className="mt-2 max-w-3xl text-sm leading-6 text-[#68756d]">Cadastre as matérias disponíveis e relacione cada uma aos professores habilitados. O aluno verá somente os professores vinculados à matéria escolhida.</p></div>
 {params.saved?<p className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">Alterações salvas.</p>:null}
 {params.error?<p className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">Não foi possível salvar. Verifique os campos e se a migration foi aplicada.</p>:null}
 {subjectError||teacherError?<p className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">Erro ao carregar dados: {subjectError?.message||teacherError?.message}</p>:null}
 <section className="mt-6 rounded-2xl border border-[#dce5dc] bg-white p-5"><h2 className="font-semibold text-[#174638]">Cadastrar matéria</h2><form action={createPrivateLessonSubject} className="mt-3 flex flex-wrap gap-3"><input name="name" required maxLength={100} placeholder="Ex.: Matemática" className="min-w-0 flex-1 rounded-xl border border-[#dce5dc] px-4 py-3 text-sm"/><input name="display_order" type="number" defaultValue="0" aria-label="Ordem" className="w-24 rounded-xl border border-[#dce5dc] px-3 py-3 text-sm"/><button className="rounded-xl bg-[#174638] px-5 py-3 text-sm font-semibold text-white">Adicionar matéria</button></form></section>
 <section className="mt-5 rounded-2xl border border-[#dce5dc] bg-white p-5"><h2 className="font-semibold text-[#174638]">Relacionar professor e matéria</h2>
 {!ids.length?<p className="mt-3 text-sm text-[#68756d]">Nenhum professor está habilitado ainda.</p>:!subjects?.length?<p className="mt-3 text-sm text-[#68756d]">Cadastre uma matéria primeiro.</p>:<form action={linkTeacherSubject} className="mt-3 grid gap-3 sm:grid-cols-[1fr_1fr_auto]"><select name="teacher_id" required className="rounded-xl border border-[#dce5dc] bg-white px-3 py-3 text-sm"><option value="">Selecione o professor</option>{(profiles||[]).map(p=><option key={p.id} value={p.id}>{p.full_name||"Professor sem nome"}</option>)}</select><select name="subject_id" required className="rounded-xl border border-[#dce5dc] bg-white px-3 py-3 text-sm"><option value="">Selecione a matéria</option>{(subjects||[]).filter(x=>x.is_active).map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select><button className="rounded-xl bg-[#174638] px-5 py-3 text-sm font-semibold text-white">Vincular</button></form>}</section>
 <section className="mt-5 rounded-2xl border border-[#dce5dc] bg-white p-5"><h2 className="font-semibold text-[#174638]">Vínculos ativos</h2>
 <div className="mt-3 divide-y divide-[#edf0eb]">{activeLinks.map(link=>{const subject=subjects?.find(x=>x.id===link.subject_id);return <div key={link.teacher_id+link.subject_id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p className="font-semibold">{subject?.name||"Matéria"}</p><p className="text-sm text-[#68756d]">{names.get(link.teacher_id)||"Professor"}</p></div><form action={unlinkTeacherSubject}><input type="hidden" name="teacher_id" value={link.teacher_id}/><input type="hidden" name="subject_id" value={link.subject_id}/><button className="rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-700">Remover vínculo</button></form></div>})}{!activeLinks.length?<p className="py-4 text-sm text-[#68756d]">Nenhum vínculo cadastrado.</p>:null}</div></section>
 </div></main>;
}
