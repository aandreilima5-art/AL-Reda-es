import { getRequestRoleProfile } from "@/lib/workspace-context";
import Link from "next/link";
import {loadAuthorizedEssaySenderNames} from "@/lib/essay-sender-names";
import {EssayCancellationControl, ResolveEssayCancellation, DuplicateEssayGroup, type DuplicateGroup} from "@/components/essay-cancellation-controls";
import { redirect } from "next/navigation";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";

const labels:Record<string,string>={draft:"Rascunho",submitted:"Na fila geral",assigned:"Atribuída",in_review:"Em correção",returned:"Devolvida",cancelled:"Cancelada"};
const statusStyle:Record<string,string>={draft:"bg-[#f1f1ed] text-[#77786f]",submitted:"bg-blue-50 text-blue-800",assigned:"bg-indigo-50 text-indigo-800",in_review:"bg-amber-50 text-amber-800",returned:"bg-green-50 text-green-800",cancelled:"bg-red-50 text-red-800"};

export default async function AdminEssaysPage({searchParams}:{searchParams:Promise<{status?:string}>}) {
  const params=await searchParams;
  const selectedStatus=params.status||"all";
  const supabase=await createSupabaseServerClient();
  const user=await getRequestUser();
  if(!user) redirect("/login");
  const me=await getRequestRoleProfile(user.id);
  if(me?.role!=="admin") redirect("/");
  let essayQuery=supabase.from("essays").select("id,student_id,course_id,title,status,submitted_at,created_at,submission_text,storage_path").order("created_at",{ascending:false}).limit(150);
  if(selectedStatus==="all") essayQuery=essayQuery.neq("status","cancelled");
  if(selectedStatus!=="all"&&Object.keys(labels).includes(selectedStatus)) essayQuery=essayQuery.eq("status",selectedStatus as any);
  const [{data:essays,error:essayError},{data:pendingRows,error:pendingError},{data:duplicateRows,error:duplicateError},{data:decidedRows}]=await Promise.all([
    essayQuery,
    supabase.from("essay_cancellation_requests").select("id,essay_id,reason,requested_by,requested_at,essays!essay_cancellation_requests_essay_id_fkey(title,student_id,submitted_at,status,storage_path,submission_text)").eq("status","pending").order("requested_at"),
    supabase.rpc("admin_essay_duplicate_candidates"),
    supabase.from("essay_cancellation_requests").select("id,essay_id,essay_title,status,reason,decision_reason,requested_by,decided_by,decided_at,refund_transaction_id").in("status",["approved","rejected"]).order("decided_at",{ascending:false}).limit(100)
  ]);
  const essayRows=essays||[];
  const pending=(pendingRows||[]) as unknown as {id:string;essay_id:string;reason:string;requested_by:string;requested_at:string;essays:{title:string;student_id:string;submitted_at:string;status:string;storage_path:string|null;submission_text:string|null}|null}[];
  const pendingIds=new Set(pending.map(r=>r.essay_id));
  const relatedIds=[...new Set([...pending.flatMap(r=>[r.requested_by,r.essays?.student_id]), ...(decidedRows||[]).flatMap(r=>[r.requested_by,r.decided_by])].filter(Boolean))] as string[];
  const groups=(duplicateRows||[]) as DuplicateGroup[];
  const paths=[...new Set([...groups.flatMap(g=>g.essays.map(e=>e.storage_path)),...pending.map(r=>r.essays?.storage_path)].filter((v):v is string=>!!v))];
  const signedPromise=(async()=>{
    const urls=new Map<string,string>();
    const bucket=supabase.storage.from("essay-submissions");
    for(let i=0;i<paths.length;i+=100){
      const chunk=paths.slice(i,i+100);
      const {data,error}=await bucket.createSignedUrls(chunk,900);
      if(error){
        await Promise.all(chunk.map(async path=>{const {data}=await bucket.createSignedUrl(path,900);if(data?.signedUrl)urls.set(path,data.signedUrl);}));
      }else for(const row of data||[])if(row.path&&row.signedUrl)urls.set(row.path,row.signedUrl);
    }
    return urls;
  })();

  const essayIds=essayRows.map(e=>e.id);
  const studentIds=[...new Set(essayRows.map(e=>e.student_id))];
  const courseIds=[...new Set(essayRows.map(e=>e.course_id).filter(Boolean))] as string[];
  const [
    {data:students},
    {data:courses},
    {data:assignments},
    {data:corrections},
    {data:earnings}, historyNames, {data:requestProfiles}, signed
  ]=await Promise.all([
    studentIds.length?supabase.from("profiles").select("id,full_name,role").in("id",studentIds):Promise.resolve({data:[] as any[]}),
    courseIds.length?supabase.from("courses").select("id,title").in("id",courseIds):Promise.resolve({data:[] as any[]}),
    essayIds.length?supabase.from("essay_assignments").select("id,essay_id,corrector_id,status,assigned_at").in("essay_id",essayIds).order("assigned_at",{ascending:false}):Promise.resolve({data:[] as any[]}),
    essayIds.length?supabase.from("essay_corrections").select("id,essay_id,assignment_id,corrector_id,status,score,general_feedback,completed_at").in("essay_id",essayIds).order("created_at",{ascending:false}):Promise.resolve({data:[] as any[]}),
    supabase.from("corrector_earnings").select("amount_snapshot"),
    loadAuthorizedEssaySenderNames((decidedRows||[]).map(r=>r.essay_id)),
    relatedIds.length?supabase.from("profiles").select("id,full_name").in("id",relatedIds):Promise.resolve({data:[]}),
    signedPromise
  ]);
  const requestNames=new Map((requestProfiles||[]).map(p=>[p.id,p.full_name]));
  const duplicateGroups=groups.map(g=>({...g,essays:g.essays.map(e=>({...e,fileUrl:e.storage_path?signed.get(e.storage_path)||null:null}))}));
  const pendingFiles=new Map(pending.map(r=>[r.id,r.essays?.storage_path?signed.get(r.essays.storage_path)||null:null]));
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
  const total=essayRows.length;
  const returnedCount=essayRows.filter(e=>e.status==="returned").length;
  const inProgressCount=essayRows.filter(e=>e.status==="in_review"||e.status==="assigned"||e.status==="submitted").length;
  const earnedTotal=(earnings||[]).reduce((sum,e)=>sum+Number(e.amount_snapshot),0);
  const statuses=[["all","Ativas e devolvidas"],["submitted","Na fila geral"],["assigned","Atribuídas"],["in_review","Em correção"],["returned","Devolvidas"],["draft","Rascunhos"],["cancelled","Canceladas"]];
  return <main className="min-h-screen bg-[#f5f6f1] text-[#20382d]"><header className="border-b border-[#e1e7df] bg-white"><div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-5"><Link href="/admin" className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#174638] text-sm font-semibold text-[#f3f1e9]">AM</span><span className="text-sm font-semibold text-[#174638]">Painel administrativo</span></Link><Link href="/admin" className="text-sm font-medium text-[#547365]">Voltar ao painel</Link></div></header>
  <div className="mx-auto max-w-7xl px-6 py-10"><div data-rsa-page-title="cluster"><p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#668173]">Operação acadêmica</p><h1 className="mt-2 text-3xl font-semibold text-[#173f33]">Redações</h1><p className="mt-2 max-w-3xl text-sm leading-6 text-[#68756d]">Acompanhe envios, atribuições, correções e remuneração registrada. Os dados financeiros são apresentados a partir dos lançamentos imutáveis.</p></div>
  <section className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4"><div className="rounded-2xl border border-[#e1e7df] bg-white p-5"><p className="text-xs text-[#758278]">Redações nesta visualização</p><p className="mt-2 text-2xl font-semibold text-[#174638]">{total}</p></div><div className="rounded-2xl border border-[#e1e7df] bg-white p-5"><p className="text-xs text-[#758278]">Aguardando / em correção</p><p className="mt-2 text-2xl font-semibold text-[#174638]">{inProgressCount}</p></div><div className="rounded-2xl border border-[#e1e7df] bg-white p-5"><p className="text-xs text-[#758278]">Devolvidas</p><p className="mt-2 text-2xl font-semibold text-[#174638]">{returnedCount}</p></div><div className="rounded-2xl border border-[#e1e7df] bg-white p-5"><p className="text-xs text-[#758278]">Remuneração registrada (histórico)</p><p className="mt-2 text-2xl font-semibold text-[#174638]">R$ {earnedTotal.toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2})}</p></div></section>
  <section id="cancelamentos" className="rsa-work-panel mt-8 scroll-mt-6 space-y-3 rounded-2xl border p-5 text-[var(--rsa-text)]">
    <h2 className="text-lg font-semibold">Histórico de cancelamentos</h2><p className="text-sm text-[var(--rsa-muted)]">Corretores habilitados podem cancelar envios diretamente, com justificativa e estorno do crédito original. Solicitações anteriores ainda pendentes: {pending.length}.</p>
    {pendingError?<p className="text-sm text-red-600">Não foi possível carregar as solicitações.</p>:!pending.length?<p className="text-sm text-[var(--rsa-muted)]">Nenhuma solicitação pendente.</p>:pending.map(r=><details key={r.id} className="rounded-xl border border-[var(--rsa-line)] p-3"><summary className="cursor-pointer font-semibold">{r.essays?.title||"Redação"} · {requestNames.get(r.essays?.student_id||"")||"Aluno"}</summary><div className="mt-3 space-y-3"><p className="text-xs text-[var(--rsa-muted)]">Solicitado por {requestNames.get(r.requested_by)||"Profissional"} em {new Date(r.requested_at).toLocaleString("pt-BR",{timeZone:"America/Recife"})}</p><p className="text-sm"><strong>Motivo:</strong> {r.reason}</p>{r.essays?.submission_text&&<p className="break-words text-xs text-[var(--rsa-muted)]">{r.essays.submission_text.slice(0,240)}</p>}{pendingFiles.get(r.id)&&<a href={pendingFiles.get(r.id)!} target="_blank" rel="noreferrer" className="text-sm font-semibold text-[var(--rsa-link)] underline">Conferir arquivo original</a>}<ResolveEssayCancellation requestId={r.id}/></div></details>)}
    {!!decidedRows?.length&&<details className="rounded-xl border border-[var(--rsa-line)] p-3"><summary className="cursor-pointer text-sm font-semibold">Registros mais recentes</summary><div className="mt-3 divide-y divide-[var(--rsa-line)]">{decidedRows.map(r=><div key={r.id} className="space-y-1 py-2 text-xs"><p className="text-sm font-medium">{r.essay_title} · {r.status==="approved"?"Cancelada e estornada":"Recusada"}</p><p>Aluno: {historyNames.get(r.essay_id)||"Nome indisponível"} · Responsável: {requestNames.get(r.decided_by||r.requested_by)||"Profissional"}</p><p className="text-[var(--rsa-muted)]">{r.decided_at?new Date(r.decided_at).toLocaleString("pt-BR",{timeZone:"America/Recife"}):""}</p><p>Justificativa: {r.decision_reason||r.reason}</p>{r.decision_reason&&r.decision_reason!==r.reason&&<p>Motivo original: {r.reason}</p>}</div>)}</div></details>}
  </section>
  <section className="rsa-work-panel mt-5 space-y-3 rounded-2xl border p-5 text-[var(--rsa-text)]"><h2 className="text-lg font-semibold">Possíveis envios duplicados ({duplicateGroups.length})</h2><p className="text-xs text-[var(--rsa-muted)]">Agrupados por aluno e título. Nenhum envio é cancelado automaticamente.</p>{duplicateError?<p className="text-sm text-red-600">Não foi possível carregar os possíveis duplicados.</p>:!duplicateGroups.length?<p className="text-sm text-[var(--rsa-muted)]">Nenhum grupo encontrado.</p>:duplicateGroups.map(g=><DuplicateEssayGroup key={g.student_id+g.normalized_title} group={g}/>)}</section>
  <section className="mt-8 rounded-2xl border border-[#e1e7df] bg-white p-5"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-semibold text-[#174638]">Filtrar por situação</h2><span className="text-xs text-[#849087]">Até 150 redações mais recentes</span></div><div className="mt-4 flex flex-wrap gap-2">{statuses.map(([value,label])=><Link key={value} href={value==="all"?"/admin/redacoes":`/admin/redacoes?status=${value}`} className={`rounded-full px-3 py-2 text-xs font-semibold ${selectedStatus===value?"bg-[#174638] text-white":"bg-[#edf2ec] text-[#477763]"}`}>{label}</Link>)}</div></section>
  <section className="mt-8"><h2 className="mb-4 text-lg font-semibold text-[#174638]">Envios recentes</h2>{essayError?<p className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{essayError.message}</p>:essayRows.length===0?<div className="rounded-2xl border border-dashed border-[#cbd8cd] bg-white p-8 text-center text-sm text-[#68756d]">Nenhuma redação encontrada para este filtro.</div>:<div className="space-y-4">{essayRows.map(essay=>{const assignment=activeAssignmentMap.get(essay.id);const correction=correctionMap.get(essay.id);return <article key={essay.id} className="rounded-2xl border border-[#e1e7df] bg-white p-5 sm:p-6"><div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><h3 className="font-semibold text-[#174638]">{essay.title}</h3><p className="mt-1 text-xs text-[#7b887f]">{studentMap.get(essay.student_id)||"Aluno"} · {essay.course_id?courseMap.get(essay.course_id)||"Curso": "Redação avulsa"} · {new Date(essay.submitted_at||essay.created_at).toLocaleString("pt-BR",{timeZone:"America/Recife"})}</p></div><span className={`rounded-full px-3 py-1.5 text-xs font-semibold ${statusStyle[essay.status]||"bg-gray-100 text-gray-700"}`}>{labels[essay.status]||essay.status}</span></div>
  <div className="mt-4 grid gap-3 sm:grid-cols-3"><div className="rounded-xl bg-[#f7f8f5] p-3"><p className="text-[11px] text-[#849087]">Corretor atual</p><p className="mt-1 text-sm font-medium text-[#315e49]">{assignment?correctorMap.get(assignment.corrector_id)||"Corretor": "Sem atribuição ativa"}</p></div><div className="rounded-xl bg-[#f7f8f5] p-3"><p className="text-[11px] text-[#849087]">Última correção</p><p className="mt-1 text-sm font-medium text-[#315e49]">{correction?({draft:"Rascunho",in_progress:"Em andamento",completed:"Concluída"} as Record<string,string>)[correction.status]||correction.status:"Ainda não iniciada"}</p></div><div className="rounded-xl bg-[#f7f8f5] p-3"><p className="text-[11px] text-[#849087]">Carteiras do aluno</p><Link href={`/admin/creditos?student=${essay.student_id}`} prefetch={false} className="mt-1 inline-block text-sm font-semibold underline">Ver créditos →</Link></div></div>
  {correction?.score!==null&&correction?.score!==undefined?<p className="mt-3 text-sm text-[#53645a]">Nota registrada: <strong>{Number(correction.score).toLocaleString("pt-BR")}</strong></p>:null}
  {essay.submission_text&&<details className="mt-3 text-sm"><summary className="cursor-pointer font-semibold text-[var(--rsa-link)]">Conferir texto original</summary><p className="mt-2 whitespace-pre-wrap break-words text-sm">{essay.submission_text}</p></details>}
  {["submitted","assigned","in_review"].includes(essay.status)&&<div className="mt-4"><EssayCancellationControl essayId={essay.id} admin pending={pendingIds.has(essay.id)}/></div>}
  </article>})}</div>}</section>
  <div className="mt-8"><Link href="/admin/creditos" className="text-sm font-semibold underline">Acessar central de créditos →</Link></div>
  </div></main>;
}
