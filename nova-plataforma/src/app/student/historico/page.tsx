import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const statusLabels:Record<string,string>={
  draft:"Rascunho",submitted:"Na fila de correção",assigned:"Aguardando correção",
  in_review:"Em correção",returned:"Devolvida",cancelled:"Cancelada",
  corrected:"Corrigida",completed:"Concluída"
};

export default async function StudentHistoryPage(){
  const supabase=await createSupabaseServerClient();
  const {data:{user}}=await supabase.auth.getUser();
  if(!user) redirect("/login");
  const {data:profile}=await supabase.from("profiles").select("full_name,role").eq("id",user.id).single();
  if(profile?.role!=="student") redirect("/");
  const [{data:creditHistory},{data:essays},{data:creditRows}]=await Promise.all([
    supabase.from("essay_credit_transactions").select("id,transaction_type,amount_delta,description,created_at").eq("student_id",user.id).order("created_at",{ascending:false}).limit(100),
    supabase.from("essays").select("id,title,status,created_at,submitted_at").eq("student_id",user.id).order("created_at",{ascending:false}).limit(100),
    supabase.from("essay_credit_transactions").select("amount_delta").eq("student_id",user.id)
  ]);
  const balance=(creditRows||[]).reduce((sum,row)=>sum+Number(row.amount_delta||0),0);
  return <main className="min-h-screen bg-[#f5f6f1] text-[#20382d]">
    <header className="border-b border-[#e1e7df] bg-white"><div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5"><Link href="/student" className="text-sm font-semibold text-[#477763]">← Área do aluno</Link><span className="text-sm text-[#68756d]">{profile.full_name||"Estudante"}</span></div></header>
    <div className="mx-auto max-w-6xl px-6 py-9">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#668173]">Minha conta</p>
      <h1 className="mt-2 text-3xl font-semibold text-[#173f33]">Histórico do aluno</h1>
      <p className="mt-2 text-sm text-[#68756d]">Consulte suas movimentações de créditos e acompanhe todas as redações enviadas.</p>
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#e1e7df] bg-white p-5"><div><p className="text-sm text-[#68756d]">Saldo atual de créditos</p><p className="mt-1 text-3xl font-semibold text-[#174638]">{balance}</p></div><Link href="/student/redacoes" className="rounded-xl bg-[#174638] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#205b49]">Enviar redação</Link></div>
      <section className="mt-7 rounded-2xl border border-[#e1e7df] bg-white p-6 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-xl font-semibold text-[#174638]">Extrato de créditos</h2><p className="mt-1 text-sm text-[#68756d]">Entradas, débitos e ajustes da sua conta.</p></div><span className="rounded-full bg-[#edf2ec] px-3 py-1 text-xs font-semibold text-[#477763]">{creditHistory?.length||0} movimentações</span></div>
        {!creditHistory?.length?<p className="mt-5 rounded-xl border border-dashed border-[#cbd8cd] p-6 text-sm text-[#68756d]">Nenhuma movimentação registrada.</p>:<div className="mt-4 divide-y divide-[#e8ece6]">{creditHistory.map(item=><div key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-4"><div className="min-w-0"><p className="text-sm font-medium text-[#34483d]">{item.description||"Movimentação de créditos"}</p><p className="mt-1 text-xs text-[#879187]">{new Date(item.created_at).toLocaleString("pt-BR",{timeZone:"America/Recife"})} · {item.transaction_type}</p></div><span className={item.amount_delta>0?"shrink-0 text-sm font-bold text-green-700":"shrink-0 text-sm font-bold text-red-700"}>{item.amount_delta>0?"+":""}{item.amount_delta}</span></div>)}</div>}
      </section>
      <section className="mt-7 rounded-2xl border border-[#e1e7df] bg-white p-6 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-xl font-semibold text-[#174638]">Histórico de redações</h2><p className="mt-1 text-sm text-[#68756d]">Acesse cada redação para consultar os detalhes e a correção.</p></div><span className="rounded-full bg-[#edf2ec] px-3 py-1 text-xs font-semibold text-[#477763]">{essays?.length||0} redações</span></div>
        {!essays?.length?<p className="mt-5 rounded-xl border border-dashed border-[#cbd8cd] p-6 text-sm text-[#68756d]">Você ainda não enviou redações.</p>:<div className="mt-4 space-y-2">{essays.map(essay=><article key={essay.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e1e7df] p-4"><div className="min-w-0"><Link href={`/student/redacoes/${essay.id}`} className="text-sm font-semibold text-[#174638] underline decoration-[#cbd8cd] underline-offset-4">{essay.title}</Link><p className="mt-1 text-xs text-[#7b887f]">Criada em {new Date(essay.created_at).toLocaleDateString("pt-BR",{timeZone:"America/Recife"})}{essay.submitted_at? ` · Enviada em ${new Date(essay.submitted_at).toLocaleDateString("pt-BR",{timeZone:"America/Recife"})}`:""}</p></div><span className="rounded-full bg-[#edf2ec] px-3 py-1 text-xs font-semibold text-[#477763]">{statusLabels[essay.status]||essay.status}</span></article>)}</div>}
      </section>
    </div>
  </main>;
}
