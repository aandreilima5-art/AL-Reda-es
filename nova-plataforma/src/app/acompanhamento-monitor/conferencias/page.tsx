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
 const admin=createSupabaseAdminClient();
 const [{data:pending,error:queueError},{data:closed,error:closedError}]=await Promise.all([admin.from("simulado_sheet_requests").select("id,student_id,exam_title,status,created_at").eq("status","pending").order("created_at",{ascending:true}).limit(100),admin.from("simulado_sheet_requests").select("id,student_id,exam_title,status,created_at,reviewed_at").neq("status","pending").order("reviewed_at",{ascending:false}).limit(30)]);
 const ids=[...new Set([...(rows||[]),...(pending||[]),...(closed||[])].map(r=>r.student_id))];
 const {data:profiles}=ids.length?await admin.from("profiles").select("id,full_name").in("id",ids):{data:[]};
 const names=new Map((profiles||[]).map(p=>[p.id,p.full_name]));
 return <main className="mx-auto max-w-6xl space-y-5 px-4 py-8"><div className="flex flex-wrap gap-4"><Link href="/acompanhamento-monitor" className="text-sm text-[var(--rsa-link)]">← Área do monitor</Link><Link href="/acompanhamento-monitor/provas" className="text-sm text-[var(--rsa-link)]">Banco de provas</Link></div><h1 className="text-3xl font-bold">Conferência de cartões-resposta</h1><p className="text-sm text-[var(--rsa-muted)]">Abra o cartão enviado, importe as marcações de uma IA externa ou preencha manualmente. Não é necessário agendamento.</p>
 <section className="space-y-3"><h2 className="text-xl font-semibold">Aguardando conferência ({pending?.length||0})</h2>{queueError?<p role="alert">Não foi possível carregar a fila.</p>:!pending?.length?<p className="text-sm text-[var(--rsa-muted)]">Nenhum cartão aguardando conferência.</p>:pending.map(r=><article key={r.id} className="flex flex-wrap justify-between items-center gap-3 rounded-xl border border-[var(--rsa-line)] bg-[var(--rsa-surface)] p-4"><div><h3 className="font-semibold">{names.get(r.student_id)||"Aluno"}</h3><p className="text-sm">{r.exam_title}</p><p className="text-xs text-[var(--rsa-muted)]">{new Date(r.created_at).toLocaleString("pt-BR",{timeZone:"America/Recife"})}</p></div><Link className="rsa-action rounded-xl px-4 py-2.5 text-sm font-semibold" href={"/acompanhamento-monitor/conferencias/"+r.id}>Abrir cartão e conferir</Link></article>)}</section>
 <details className="rounded-xl border border-[var(--rsa-line)] p-4"><summary className="font-semibold cursor-pointer">Cartões já analisados</summary>{closedError?<p>Não foi possível carregar o histórico.</p>:!closed?.length?<p className="mt-2 text-sm">Nenhum cartão analisado.</p>:closed.map(r=><div key={r.id} className="mt-3 border-t border-[var(--rsa-line)] pt-3 flex flex-wrap justify-between gap-2"><div><p className="font-semibold">{names.get(r.student_id)||"Aluno"} · {r.exam_title}</p><p className="text-sm">{r.status==="completed"?"Conferido":"Devolvido"}</p></div><Link href={"/acompanhamento-monitor/conferencias/"+r.id} className="text-sm underline">Ver cartão</Link></div>)}</details>
 <h2 className="text-xl font-semibold">Resultados recentes (digitais e conferidos)</h2>{error?<p role="alert">Não foi possível carregar as conferências.</p>:!rows?.length?<p>Nenhuma conferência enviada.</p>:rows.map(r=><section className="space-y-2" key={r.id}><h2 className="font-semibold">{names.get(r.student_id)||"Aluno"}</h2><AutoResultCard result={r as AutoResult}/></section>)}</main>;
}
