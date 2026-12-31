import MediaDisplay from "@/components/monitoria/media-display";
import {loadMonitoringMedia} from "@/lib/supabase/monitoring-media";
import { getRequestRoleProfile } from "@/lib/workspace-context";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";
import QuestionAttachment from "@/components/question-attachment";
import { signedQuestionAttachments } from "@/lib/supabase/question-attachments";
const dt=(v:string)=>new Date(v).toLocaleString("pt-BR",{timeZone:"America/Recife",day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit"});
export default async function AdminQuestions({searchParams}:{searchParams:Promise<{status?:string;subject?:string;page?:string}>}) {
  const params=await searchParams,s=await createSupabaseServerClient();
  const user=await getRequestUser();
  if(!user)redirect("/login");
  const profile=await getRequestRoleProfile(user.id);
  if(profile?.role!=="admin")redirect("/");
  const status=params.status==="answered"||params.status==="pending"?params.status:"all";
  const subject=params.subject&&/^[0-9a-f-]{36}$/i.test(params.subject)?params.subject:"";
  const page=Math.max(1,Math.min(10000,Math.trunc(Number(params.page)||1)));
  let query=s.from("student_general_questions").select("id,subject_name,student_name,title,question,status,answer,answered_by_name,answered_at,created_at,attachment_path,attachment_name",{count:"exact"});
  if(status!=="all")query=query.eq("status",status);
  if(subject)query=query.eq("subject_id",subject);
  const [{data:items,error,count},{data:subjects},{count:pending},{count:answered}]=await Promise.all([
    query.order("created_at",{ascending:false}).range((page-1)*30,page*30-1),
    s.from("private_lesson_subjects").select("id,name").order("name"),
    s.from("student_general_questions").select("id",{count:"exact",head:true}).eq("status","pending"),
    s.from("student_general_questions").select("id",{count:"exact",head:true}).eq("status","answered")
  ]);
  const media=await loadMonitoringMedia(s,"general",(items||[]).map(q=>q.id));
  const attachmentUrls=await signedQuestionAttachments(s,items||[]);
  const lastPage=Math.max(1,Math.ceil((count||0)/30));
  const total=pending===null||answered===null?null:pending+answered;
  const href=(p:number)=>"/admin/duvidas?status="+status+"&subject="+encodeURIComponent(subject)+"&page="+p;
  return <main className="min-h-screen bg-[#071827] px-5 py-9 text-white sm:px-8"><div className="mx-auto max-w-6xl">
    <Link href="/admin" className="text-sm font-semibold text-[#69f0c4]">← Administração</Link>
    <div data-rsa-page-title="cluster"><h1 className="mt-5 text-3xl font-black">Central de dúvidas</h1><p className="mt-2 text-sm text-slate-400">Acompanhe as perguntas dos alunos, a distribuição por disciplina e as respostas registradas pelos monitores.</p></div>
    <div className="mt-6 grid gap-3 sm:grid-cols-3">{[{label:"Total de dúvidas",value:total,tone:"text-sky-300"},{label:"Pendentes",value:pending,tone:"text-amber-200"},{label:"Respondidas",value:answered,tone:"text-[#69f0c4]"}].map(i=><article key={i.label} className="rounded-2xl border border-white/10 bg-[#10283d] p-5"><p className="text-sm text-slate-400">{i.label}</p><p className={"mt-2 text-3xl font-black "+i.tone}>{i.value??"—"}</p></article>)}</div>
    <form method="get" className="mt-5 flex flex-wrap items-end gap-3 rounded-2xl border border-white/10 bg-[#10283d] p-5"><label className="min-w-40 flex-1 text-xs font-semibold text-slate-300">Disciplina<select name="subject" defaultValue={subject} className="mt-2 w-full rounded-xl border border-white/10 bg-[#0a2032] p-3 text-sm"><option value="">Todas</option>{(subjects||[]).map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label><label className="min-w-40 flex-1 text-xs font-semibold text-slate-300">Status<select name="status" defaultValue={status} className="mt-2 w-full rounded-xl border border-white/10 bg-[#0a2032] p-3 text-sm"><option value="all">Todas</option><option value="pending">Pendentes</option><option value="answered">Respondidas</option></select></label><button className="rounded-xl bg-[#20d6a0] px-5 py-3 text-sm font-bold text-[#08283a]">Filtrar</button><Link href="/admin/monitores" className="rounded-xl border border-white/10 px-4 py-3 text-sm font-bold text-[#69f0c4]">Gestão de monitores</Link></form>
    {error?<p role="alert" className="mt-5 rounded-xl bg-red-500/15 p-4 text-red-200">Não foi possível carregar as dúvidas.</p>:!items?.length?<p className="mt-5 rounded-xl border border-dashed border-white/10 p-5 text-sm text-slate-400">Nenhuma dúvida encontrada.</p>:<div className="mt-5 space-y-3">{items.map(q=><details key={q.id} className="rounded-2xl border border-white/10 bg-[#10283d] p-5"><summary className="cursor-pointer"><div className="inline-flex w-full flex-wrap items-center justify-between gap-2"><div><p className="text-xs font-bold text-[#69f0c4]">{q.subject_name} · {q.student_name} · {dt(q.created_at)}</p><p className="mt-2 font-bold">{q.title}</p></div><span className={"rounded-full px-3 py-1 text-xs font-bold "+(q.status==="answered"?"bg-emerald-500/15 text-emerald-200":"bg-amber-300/10 text-amber-200")}>{q.status==="answered"?"Respondida":"Pendente"}</span></div></summary><p className="mt-4 whitespace-pre-wrap break-words text-sm leading-6 text-slate-300">{q.question}</p><MediaDisplay media={media} id={q.id} side="question"/>{q.attachment_path?<QuestionAttachment name={q.attachment_name} url={attachmentUrls.get(q.attachment_path)}/>:null}{q.answer?<div className="mt-4 rounded-xl bg-[#20d6a0]/10 p-4"><p className="text-xs font-bold text-[#69f0c4]">{q.answered_by_name} {q.answered_at?" · "+dt(q.answered_at):""}</p><p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6">{q.answer}</p><MediaDisplay media={media} id={q.id} side="answer"/></div>:<p className="mt-3 text-xs text-slate-400">Aguardando monitor habilitado na disciplina.</p>}</details>)}</div>}
    {lastPage>1?<nav className="mt-5 flex justify-between text-sm text-slate-300"><div>{page>1?<Link href={href(page-1)} className="text-[#69f0c4]">← Anterior</Link>:null}</div><span>Página {page} de {lastPage}</span><div>{page<lastPage?<Link href={href(page+1)} className="text-[#69f0c4]">Próxima →</Link>:null}</div></nav>:null}
  </div></main>;
}