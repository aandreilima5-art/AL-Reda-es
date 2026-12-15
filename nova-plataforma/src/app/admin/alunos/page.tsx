import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import DeleteAccountButton from "../contas/DeleteAccountButton";

export default async function AdminStudentsPage() {
  const supabase=await createSupabaseServerClient();
  const {data:{user}}=await supabase.auth.getUser();
  if(!user) redirect("/login");
  const {data:me}=await supabase.from("profiles").select("role").eq("id",user.id).single();
  if(me?.role!=="admin") redirect("/");
  const [{data:profiles,error},{data:enrollments},{data:courses},{data:ledger},{data:essays}] = await Promise.all([
    supabase.from("profiles").select("id,full_name,created_at").eq("role","student").order("created_at",{ascending:false}).limit(250),
    supabase.from("course_enrollments").select("id,student_id,course_id,status,starts_at,ends_at").order("created_at",{ascending:false}),
    supabase.from("courses").select("id,title"),
    supabase.from("essay_credit_transactions").select("student_id,amount_delta,created_at"),
    supabase.from("essays").select("id,student_id,status,created_at")
  ]);
  const people=profiles||[];
  const courseMap=new Map((courses||[]).map(c=>[c.id,c.title]));
  const now=Date.now();
  const balances=new Map<string,number>();
  for(const row of ledger||[]) balances.set(row.student_id,(balances.get(row.student_id)||0)+row.amount_delta);
  const essayCounts=new Map<string,number>();
  for(const row of essays||[]) essayCounts.set(row.student_id,(essayCounts.get(row.student_id)||0)+1);
  const activeEnrollments=(enrollments||[]).filter(e=>e.status==="active"&&new Date(e.starts_at).getTime()<=now&&(!e.ends_at||new Date(e.ends_at).getTime()>now));
  const enrollmentMap=new Map<string,any[]>();
  for(const e of activeEnrollments){const list=enrollmentMap.get(e.student_id)||[];list.push(e);enrollmentMap.set(e.student_id,list);}
  return <main className="min-h-screen bg-[#f5f6f1] text-[#20382d]"><header className="border-b border-[#e1e7df] bg-white"><div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-5"><Link href="/admin" className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#174638] text-sm font-semibold text-[#f3f1e9]">AM</span><span className="text-sm font-semibold text-[#174638]">Painel administrativo</span></Link><Link href="/admin" className="text-sm font-medium text-[#547365]">Voltar ao painel</Link></div></header>
  <div className="mx-auto max-w-7xl px-6 py-10"><p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#668173]">Gestão de usuários</p><h1 className="mt-2 text-3xl font-semibold text-[#173f33]">Alunos</h1><p className="mt-2 max-w-3xl text-sm leading-6 text-[#68756d]">Visão administrativa dos usuários que já foram ativados como alunos após uma compra confirmada, com matrículas, créditos e histórico de envios. Esta tela é somente de consulta.</p>
    <section className="mt-8 grid gap-4 sm:grid-cols-3"><div className="rounded-2xl border border-[#e1e7df] bg-white p-5"><p className="text-xs text-[#758278]">Alunos cadastrados</p><p className="mt-2 text-2xl font-semibold text-[#174638]">{people.length}</p></div><div className="rounded-2xl border border-[#e1e7df] bg-white p-5"><p className="text-xs text-[#758278]">Matrículas ativas</p><p className="mt-2 text-2xl font-semibold text-[#174638]">{activeEnrollments.length}</p></div><div className="rounded-2xl border border-[#e1e7df] bg-white p-5"><p className="text-xs text-[#758278]">Redações registradas</p><p className="mt-2 text-2xl font-semibold text-[#174638]">{(essays||[]).length}</p></div></section>
    <section className="mt-8"><div className="mb-4 flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold text-[#174638]">Alunos cadastrados</h2><span className="text-xs text-[#849087]">Até 250 contas mais recentes</span></div>{error?<p className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error.message}</p>:people.length===0?<div className="rounded-2xl border border-dashed border-[#cbd8cd] bg-white p-8 text-center text-sm text-[#68756d]">Nenhum aluno ativo encontrado.</div>:<div className="space-y-3">{people.map(p=>{const studentEnrollments=enrollmentMap.get(p.id)||[];return <article key={p.id} className="rounded-2xl border border-[#e1e7df] bg-white p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-semibold text-[#174638]">{p.full_name||"Aluno sem nome"}</h3><p className="mt-1 text-xs text-[#849087]">ID: {p.id} · Conta desde {new Date(p.created_at).toLocaleDateString("pt-BR",{timeZone:"America/Recife"})}</p></div><div className="flex gap-2"><span className="rounded-full bg-[#edf2ec] px-3 py-1.5 text-xs font-semibold text-[#477763]">{balances.get(p.id)||0} crédito(s)</span><span className="rounded-full bg-[#f2f3ef] px-3 py-1.5 text-xs font-semibold text-[#68756d]">{essayCounts.get(p.id)||0} redação(ões)</span><DeleteAccountButton userId={p.id} userName={p.full_name||"este aluno"} /></div></div><div className="mt-4 border-t border-[#e8ece6] pt-4"><p className="text-xs font-semibold uppercase tracking-wide text-[#7b887f]">Matrículas ativas ({studentEnrollments.length})</p>{studentEnrollments.length?<div className="mt-2 flex flex-wrap gap-2">{studentEnrollments.map(e=><span key={e.id} className="rounded-lg bg-[#f7f8f5] px-3 py-2 text-xs text-[#53645a]">{courseMap.get(e.course_id)||"Curso"}{e.ends_at?" · até "+new Date(e.ends_at).toLocaleDateString("pt-BR",{timeZone:"America/Recife"}):" · sem data final"}</span>)}</div>:<p className="mt-2 text-sm text-[#849087]">Sem matrícula ativa no momento.</p>}</div></article>})}</div>}</section>
  </div></main>;
}
