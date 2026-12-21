import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { adjustStudentCredits } from "./actions";

const labels:Record<string,string>={draft:"Rascunho",submitted:"Na fila geral",assigned:"Atribuída",in_review:"Em correção",returned:"Devolvida",cancelled:"Cancelada"};
const statusStyle:Record<string,string>={draft:"bg-[#f1f1ed] text-[#77786f]",submitted:"bg-blue-50 text-blue-800",assigned:"bg-indigo-50 text-indigo-800",in_review:"bg-amber-50 text-amber-800",returned:"bg-green-50 text-green-800",cancelled:"bg-red-50 text-red-800"};

export default async function AdminEssaysPage({searchParams}:{searchParams:Promise<{status?:string}>}) {
  const params=await searchParams;
  const selectedStatus=params.status||"all";
  const supabase=await createSupabaseServerClient();
  const {data:{user}}=await supabase.auth.getUser();
  if(!user) redirect("/login");
  const {data:me}=await supabase.from("profiles").select("role").eq("id",user.id).single();
  if(me?.role!=="admin") redirect("/");
  let essayQuery=supabase.from("essays").select("id,student_id,course_id,title,status,submitted_at,created_at,submission_text,storage_path").order("created_at",{ascending:false}).limit(150);
  if(selectedStatus!=="all"&&Object.keys(labels).includes(selectedStatus)) essayQuery=essayQuery.eq("status",selectedStatus as any);
  const {data:essays,error:essayError}=await essayQuery;
  const essayRows=essays||[];
  const essayIds=essayRows.map(e=>e.id);
  const studentIds=[...new Set(essayRows.map(e=>e.student_id))];
  const courseIds=[...new Set(essayRows.map(e=>e.course_id).filter(Boolean))] as string[];
  const [
    {data:students},
    {data:courses},
    {data:assignments},
    {data:corrections},
    {data:earnings},
    {data:ledger}
  ]=await Promise.all([
    studentIds.length?supabase.from("profiles").select("id,full_name,role").in("id",studentIds):Promise.resolve({data:[] as any[]}),
    courseIds.length?supabase.from("courses").select("id,title").in("id",courseIds):Promise.resolve({data:[] as any[]}),
    essayIds.length?supabase.from("essay_assignments").select("id,essay_id,corrector_id,status,assigned_at").in("essay_id",essayIds).order("assigned_at",{ascending:false}):Promise.resolve({data:[] as any[]}),
    essayIds.length?supabase.from("essay_corrections").select("id,essay_id,assignment_id,corrector_id,status,score,general_feedback,completed_at").in("essay_id",essayIds).order("created_at",{ascending:false}):Promise.resolve({data:[] as any[]}),
    supabase.from("corrector_earnings").select("amount_snapshot"),
    studentIds.length?supabase.from("essay_credit_transactions").select("student_id,amount_delta").in("student_id",studentIds):Promise.resolve({data:[] as any[]})
  ]);
  const studentProfiles=(students||[]).filter(p=>p.role==="student");
  const studentMap=new Map(studentProfiles.map(p=>[p.id,p.full_name||"Aluno sem nome"]));
  const courseMap=new Map((courses||[]).map(c=>[c.id,c.title]));
  const correctorIds=[...new Set([...(assignments||[]).map(a=>a.corrector_id),...(corrections||[]).map(c=>c.corrector_id)])];
  const {data:correctorNames}=correctorIds.length?await supabase.from("profiles").select("id,full_name").in("id",correctorIds):{data:[]};
  const correctorMap=new Map((correctorNames||[]).map(p=>[p.id,p.full_name||"Corretor"]));
  const activeAssignmentMap=new Map<string,any>();
  for(const a of assignments||[]) if(a.status==="active"&&!activeAssignmentMap.has(a.essay_id)) activeAssignmentMap.set(a.essay_id,a);
  const correctionMap=new Map<string,any>();
  for(const c of corrections||[]) if(!correctionMap.has(c.essay_id)) correctionMap.set(c.essay_id,c);
  const balances=new Map<string,number>();
  for(const row of ledger||[]) balances.set(row.student_id,(balances.get(row.student_id)||0)+row.amount_delta);
  const total=essayRows.length;
  const returnedCount=essayRows.filter(e=>e.status==="returned").length;
  const inProgressCount=essayRows.filter(e=>e.status==="in_review"||e.status==="assigned"||e.status==="submitted").length;
  const earnedTotal=(earnings||[]).reduce((sum,e)=>sum+Number(e.amount_snapshot),0);
  const statuses=[["all","Todas"],["submitted","Na fila geral"],["assigned","Atribuídas"],["in_review","Em correção"],["returned","Devolvidas"],["draft","Rascunhos"],["cancelled","Canceladas"]];
  return <main className="min-h-screen bg-[#f5f6f1] text-[#20382d]"><header className="border-b border-[#e1e7df] bg-white"><div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-5"><Link href="/admin" className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#174638] text-sm font-semibold text-[#f3f1e9]">AM</span><span className="text-sm font-semibold text-[#174638]">Painel administrativo</span></Link><Link href="/admin" className="text-sm font-medium text-[#547365]">Voltar ao painel</Link></div></header>
  <div className="mx-auto max-w-7xl px-6 py-10"><p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#668173]">Operação acadêmica</p><h1 className="mt-2 text-3xl font-semibold text-[#173f33]">Redações</h1><p className="mt-2 max-w-3xl text-sm leading-6 text-[#68756d]">Acompanhe envios, atribuições, correções e remuneração registrada. Os dados financeiros são apresentados a partir dos lançamentos imutáveis.</p>
  <section className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4"><div className="rounded-2xl border border-[#e1e7df] bg-white p-5"><p className="text-xs text-[#758278]">Redações nesta visualização</p><p className="mt-2 text-2xl font-semibold text-[#174638]">{total}</p></div><div className="rounded-2xl border border-[#e1e7df] bg-white p-5"><p className="text-xs text-[#758278]">Aguardando / em correção</p><p className="mt-2 text-2xl font-semibold text-[#174638]">{inProgressCount}</p></div><div className="rounded-2xl border border-[#e1e7df] bg-white p-5"><p className="text-xs text-[#758278]">Devolvidas</p><p className="mt-2 text-2xl font-semibold text-[#174638]">{returnedCount}</p></div><div className="rounded-2xl border border-[#e1e7df] bg-white p-5"><p className="text-xs text-[#758278]">Remuneração registrada (histórico)</p><p className="mt-2 text-2xl font-semibold text-[#174638]">R$ {earnedTotal.toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2})}</p></div></section>
  <section className="mt-8 rounded-2xl border border-[#e1e7df] bg-white p-5"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-semibold text-[#174638]">Filtrar por situação</h2><span className="text-xs text-[#849087]">Até 150 redações mais recentes</span></div><div className="mt-4 flex flex-wrap gap-2">{statuses.map(([value,label])=><Link key={value} href={value==="all"?"/admin/redacoes":`/admin/redacoes?status=${value}`} className={`rounded-full px-3 py-2 text-xs font-semibold ${selectedStatus===value?"bg-[#174638] text-white":"bg-[#edf2ec] text-[#477763]"}`}>{label}</Link>)}</div></section>
  <section className="mt-8"><h2 className="mb-4 text-lg font-semibold text-[#174638]">Envios recentes</h2>{essayError?<p className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{essayError.message}</p>:essayRows.length===0?<div className="rounded-2xl border border-dashed border-[#cbd8cd] bg-white p-8 text-center text-sm text-[#68756d]">Nenhuma redação encontrada para este filtro.</div>:<div className="space-y-4">{essayRows.map(essay=>{const assignment=activeAssignmentMap.get(essay.id);const correction=correctionMap.get(essay.id);return <article key={essay.id} className="rounded-2xl border border-[#e1e7df] bg-white p-5 sm:p-6"><div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><h3 className="font-semibold text-[#174638]">{essay.title}</h3><p className="mt-1 text-xs text-[#7b887f]">{studentMap.get(essay.student_id)||"Aluno"} · {essay.course_id?courseMap.get(essay.course_id)||"Curso": "Redação avulsa"} · {new Date(essay.submitted_at||essay.created_at).toLocaleString("pt-BR",{timeZone:"America/Recife"})}</p></div><span className={`rounded-full px-3 py-1.5 text-xs font-semibold ${statusStyle[essay.status]||"bg-gray-100 text-gray-700"}`}>{labels[essay.status]||essay.status}</span></div>
  <div className="mt-4 grid gap-3 sm:grid-cols-3"><div className="rounded-xl bg-[#f7f8f5] p-3"><p className="text-[11px] text-[#849087]">Corretor atual</p><p className="mt-1 text-sm font-medium text-[#315e49]">{assignment?correctorMap.get(assignment.corrector_id)||"Corretor": "Sem atribuição ativa"}</p></div><div className="rounded-xl bg-[#f7f8f5] p-3"><p className="text-[11px] text-[#849087]">Última correção</p><p className="mt-1 text-sm font-medium text-[#315e49]">{correction?({draft:"Rascunho",in_progress:"Em andamento",completed:"Concluída"} as Record<string,string>)[correction.status]||correction.status:"Ainda não iniciada"}</p></div><div className="rounded-xl bg-[#f7f8f5] p-3"><p className="text-[11px] text-[#849087]">Saldo de créditos do aluno</p><p className="mt-1 text-sm font-medium text-[#315e49]">{balances.get(essay.student_id)||0} crédito(s)</p></div></div>
  {correction?.score!==null&&correction?.score!==undefined?<p className="mt-3 text-sm text-[#53645a]">Nota registrada: <strong>{Number(correction.score).toLocaleString("pt-BR")}</strong></p>:null}
  </article>})}</div>}</section>
  <section className="mt-10 rounded-2xl border border-[#e1e7df] bg-white p-6"><h2 className="text-lg font-semibold text-[#174638]">Ajuste administrativo de créditos</h2><p className="mt-1 text-sm text-[#68756d]">Use para compensações ou correções manuais. Todo ajuste exige motivo e fica registrado no extrato; saldo negativo não é permitido.</p><form action={adjustStudentCredits} className="mt-5 grid gap-3 md:grid-cols-4"><select name="student_id" required defaultValue="" className="rounded-xl border border-[#dce4dc] bg-white px-3 py-3 text-sm md:col-span-1"><option value="" disabled>Selecione o aluno</option>{studentProfiles.map(s=><option key={s.id} value={s.id}>{s.full_name||"Aluno"} · {s.id.slice(0,6)}</option>)}</select><input name="credits_delta" type="number" step="1" min="-1000" max="1000" required placeholder="Ex.: 2 ou -1" className="rounded-xl border border-[#dce4dc] px-3 py-3 text-sm"/><input name="reason" required minLength={5} maxLength={300} placeholder="Motivo do ajuste" className="rounded-xl border border-[#dce4dc] px-3 py-3 text-sm md:col-span-1"/><button className="rounded-xl bg-[#174638] px-4 py-3 text-sm font-semibold text-white">Registrar ajuste</button></form></section>
  </div></main>;
}
