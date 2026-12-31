import { getRequestRoleProfile } from "@/lib/workspace-context";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";

const statusLabels:Record<string,string>={
  draft:"Rascunho",submitted:"Na fila de correção",assigned:"Aguardando correção",
  in_review:"Em correção",returned:"Devolvida",cancelled:"Cancelada",
  corrected:"Corrigida",completed:"Concluída"
};

export default async function StudentHistoryPage(){
  const supabase=await createSupabaseServerClient();
  const user=await getRequestUser();
  if(!user) redirect("/login");
  const profile=await getRequestRoleProfile(user.id);
  if(profile?.role!=="student") redirect("/");
  const [{data:essays},{data:monitoringFeedback,error:monitoringError},{data:corrections}]=await Promise.all([
    supabase.from("essays").select("id,title,status,created_at,submitted_at").eq("student_id",user.id).neq("status","cancelled").order("created_at",{ascending:false}).limit(100),
    supabase.from("essay_monitoring_feedback").select("booking_id,title,score,score_max,published_at,rubric_snapshot").eq("student_id",user.id).eq("published",true).order("published_at",{ascending:false}).limit(100),
    supabase.from("essay_corrections").select("essay_id,score,completed_at,rubric_snapshot,essays!inner(student_id)").eq("essays.student_id",user.id).eq("status","completed").order("completed_at",{ascending:false}).limit(100)
  ]);
  const correctionMap=new Map<string,NonNullable<typeof corrections>[number]>();
  for(const item of corrections||[])if(!correctionMap.has(item.essay_id))correctionMap.set(item.essay_id,item);
  const history=[
    ...(essays||[]).map(essay=>{const c=correctionMap.get(essay.id);return {id:"essay-"+essay.id,title:essay.title,href:"/student/redacoes/"+essay.id,kind:"Correção de redação",status:statusLabels[essay.status]||essay.status,at:c?.completed_at||essay.submitted_at||essay.created_at,score:c?.score??null,max:c?.rubric_snapshot?.max_score??null};}),
    ...(monitoringFeedback||[]).map(item=>({id:"monitoring-"+item.booking_id,title:item.title||"Monitoria de redação",href:"/student/redacoes/monitoria/"+item.booking_id,kind:item.rubric_snapshot?.title?"Monitoria de redação · "+item.rubric_snapshot.title:"Monitoria de redação",status:"Devolutiva disponível",at:item.published_at,score:item.score,max:item.score_max}))
  ].sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
  return <main className="min-h-screen bg-[#f5f6f1] text-[#20382d]">
    <header className="border-b border-[#e1e7df] bg-white"><div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5"><Link href="/student" className="text-sm font-semibold text-[#477763]">← Área do aluno</Link><span className="text-sm text-[#68756d]">{profile.full_name||"Estudante"}</span></div></header>
    <div className="mx-auto max-w-6xl px-6 py-9">
      <div data-rsa-page-title="cluster"><p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#668173]">Minha conta</p>
      <h1 className="mt-2 text-3xl font-semibold text-[#173f33]">Histórico do aluno</h1>
      <p className="mt-2 text-sm text-[#68756d]">Acompanhe suas redações e devolutivas.</p></div>
      <section id="redacoes" className="mt-7 scroll-mt-6 rounded-2xl border border-[#e1e7df] bg-white p-6 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-xl font-semibold text-[#174638]">Histórico de redações</h2><p className="mt-1 text-sm text-[#68756d]">Correções e devolutivas de monitoria em um só lugar.</p></div><span className="rounded-full bg-[#edf2ec] px-3 py-1 text-xs font-semibold text-[#477763]">{history.length} registro(s)</span></div>
        {monitoringError&&<p role="alert" className="mt-3 text-sm text-red-700">Não foi possível carregar as devolutivas de monitoria.</p>}
        {!history.length?<p className="mt-5 rounded-xl border border-dashed border-[#cbd8cd] p-6 text-sm text-[#68756d]">Você ainda não possui redações ou devolutivas de monitoria.</p>:<div className="mt-4 space-y-2">{history.map(item=><article key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e1e7df] p-4"><div className="min-w-0"><p className="mb-1 text-xs font-semibold text-[#477763]">{item.kind}</p><Link href={item.href} prefetch={false} className="text-sm font-semibold text-[#174638] underline decoration-[#cbd8cd] underline-offset-4">{item.title}</Link><p className="mt-1 text-xs text-[#7b887f]">{new Date(item.at).toLocaleDateString("pt-BR",{timeZone:"America/Recife"})} · {item.status}</p></div>{item.score!=null?<p className="text-lg font-bold text-[#174638]">{Number(item.score).toLocaleString("pt-BR")}{item.max!=null&&<span className="text-xs font-medium text-[#68756d]"> / {Number(item.max).toLocaleString("pt-BR")}</span>}</p>:<span className="rounded-full bg-[#edf2ec] px-3 py-1 text-xs font-semibold text-[#477763]">{item.status}</span>}</article>)}</div>}

      </section>
    </div>
  </main>;
}
