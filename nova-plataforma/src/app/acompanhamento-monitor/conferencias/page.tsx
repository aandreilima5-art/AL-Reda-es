import Link from "next/link";
import {redirect} from "next/navigation";
import {createSupabaseServerClient,getRequestUser} from "@/lib/supabase/server";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
import AutoResultCard from "@/components/simulado/auto-result";
import type {AutoResult} from "@/components/simulado/auto-types";
export const dynamic="force-dynamic";
export default async function MonitorConferencias(){
 const s=await createSupabaseServerClient(),user=await getRequestUser();if(!user)redirect("/login");
 const {data:allowed}=await s.rpc("can_manage_simulado_exams");if(allowed!==true)redirect("/");
 const {data:rows,error}=await s.from("simulado_auto_submissions").select("id,student_id,exam_title,question_count,correct_count,wrong_count,blank_count,annulled_count,groups,detail,created_at").order("created_at",{ascending:false}).limit(50);
 const ids=[...new Set((rows||[]).map(r=>r.student_id))];const admin=createSupabaseAdminClient();
 const {data:profiles}=ids.length?await admin.from("profiles").select("id,full_name").in("id",ids):{data:[]};
 const names=new Map((profiles||[]).map(p=>[p.id,p.full_name]));
 return <main className="mx-auto max-w-6xl space-y-5 px-4 py-8"><div className="flex flex-wrap gap-4"><Link href="/acompanhamento-monitor" className="text-sm text-[var(--rsa-link)]">← Área do monitor</Link><Link href="/acompanhamento-monitor/provas" className="text-sm text-[var(--rsa-link)]">Banco de provas</Link></div><h1 className="text-3xl font-bold">Conferências automáticas recentes</h1><p className="text-sm text-[var(--rsa-muted)]">Resultados já calculados pelos cartões enviados pelos alunos. Não são agendamentos nem exigem uma correção individual.</p>{error?<p role="alert">Não foi possível carregar as conferências.</p>:!rows?.length?<p>Nenhuma conferência enviada.</p>:rows.map(r=><section className="space-y-2" key={r.id}><h2 className="font-semibold">{names.get(r.student_id)||"Aluno"}</h2><AutoResultCard result={r as AutoResult}/></section>)}</main>;
}
