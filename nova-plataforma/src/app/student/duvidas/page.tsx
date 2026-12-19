import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { submitGeneralQuestion } from "./actions";

const dt=(v:string)=>new Date(v).toLocaleString("pt-BR",{timeZone:"America/Recife",day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit"});
const field="mt-2 w-full rounded-xl border border-white/10 bg-[#0a2032] px-4 py-3 text-sm text-white focus:outline-none focus:border-[#20d6a0]";
const perPage=20;
export default async function StudentQuestions({searchParams}:{searchParams:Promise<{status?:string;page?:string;sent?:string;error?:string}>}) {
  const params=await searchParams,s=await createSupabaseServerClient();
  const {data:{user}}=await s.auth.getUser();
  if(!user)redirect("/login");
  const {data:profile}=await s.from("profiles").select("role").eq("id",user.id).maybeSingle();
  if(profile?.role!=="student")redirect("/");
  const status=params.status==="pending"||params.status==="answered"?params.status:"all";
  const page=Math.max(1,Math.min(10000,Math.trunc(Number(params.page)||1)));
  let query=s.from("student_general_questions").select("id,subject_name,title,question,status,answer,answered_by_name,answered_at,created_at",{count:"exact"}).eq("student_id",user.id);
  if(status!=="all")query=query.eq("status",status);
  const [{data:subjects,error:subjectsError},{data:questions,error:questionsError,count},{count:pending},{count:answered}]=await Promise.all([
    s.rpc("list_general_question_subjects"),
    query.order("created_at",{ascending:false}).range((page-1)*perPage,page*perPage-1),
    s.from("student_general_questions").select("id",{count:"exact",head:true}).eq("student_id",user.id).eq("status","pending"),
    s.from("student_general_questions").select("id",{count:"exact",head:true}).eq("student_id",user.id).eq("status","answered")
  ]);
  const total=pending===null||answered===null?null:pending+answered;
  const subjectList=(subjects||[]) as {id:string;name:string}[];
  const lastPage=Math.max(1,Math.ceil((count||0)/perPage));
  return <main className="min-h-screen bg-[#071827] px-5 py-9 text-slate-100 sm:px-8"><div className="mx-auto max-w-6xl">
    <Link href="/student" className="text-sm font-semibold text-[#69f0c4]">← Área do aluno</Link>
    <section className="mt-5 rounded-[2rem] border border-white/10 bg-gradient-to-br from-[#123c48] via-[#102c42] to-[#292647] p-6 sm:p-9">
      <h1 className="text-3xl font-black sm:text-4xl">Minhas Dúvidas</h1>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-300">Envie uma pergunta sobre a matéria que está estudando. A equipe de monitores da disciplina responderá por aqui.</p>
    </section>
    <div className="mt-5 grid gap-3 grid-cols-1 sm:grid-cols-3">
      {[{label:"Enviadas",value:total,tone:"text-sky-300"},{label:"Aguardando resposta",value:pending,tone:"text-amber-200"},{label:"Respondidas",value:answered,tone:"text-[#69f0c4]"}].map(item=><div key={item.label} className="rounded-2xl border border-white/10 bg-[#10283d] p-5"><p className="text-sm font-medium text-slate-400">{item.label}</p><p className={"mt-2 text-3xl font-black "+item.tone}>{item.value??"—"}</p></div>)}
    </div>
    {params.sent?<p role="status" className="mt-5 rounded-xl bg-emerald-500/15 p-4 text-sm text-emerald-200">Dúvida enviada! Ela já está disponível para os monitores da disciplina.</p>:null}
    {params.error?<p role="alert" className="mt-5 rounded-xl bg-red-500/15 p-4 text-sm text-red-200">Não foi possível enviar a dúvida. Confira os campos e a disponibilidade dos monitores.</p>:null}
    <section className="mt-6 rounded-2xl border border-white/10 bg-[#10283d] p-5 sm:p-7">
      <h2 className="text-xl font-bold">Nova dúvida</h2>
      {subjectsError?<p role="alert" className="mt-4 text-sm text-red-200">Não foi possível carregar as disciplinas. Tente novamente.</p>:!subjectList.length?<p className="mt-4 text-sm text-slate-400">Nenhuma disciplina tem monitores disponíveis no momento.</p>:<form action={submitGeneralQuestion} className="mt-4 grid gap-4">
        <label className="text-sm font-semibold text-slate-300">Disciplina<select name="subject_id" required defaultValue="" className={field}><option value="" disabled>Selecione a disciplina</option>{subjectList.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
        <label className="text-sm font-semibold text-slate-300">Assunto<input name="title" required minLength={3} maxLength={140} placeholder="Ex.: Equações de segundo grau" className={field}/></label>
        <label className="text-sm font-semibold text-slate-300">Sua dúvida<textarea name="question" required minLength={10} maxLength={5000} rows={5} placeholder="Descreva a dúvida e o ponto em que encontrou dificuldade." className={field}/></label>
        <div><button className="rounded-xl bg-[#20d6a0] px-5 py-3 text-sm font-bold text-[#08283a] hover:bg-[#69f0c4]">Enviar dúvida</button></div>
      </form>}
    </section>
    <section className="mt-8 pb-12"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-bold">Acompanhe suas perguntas</h2><nav aria-label="Filtrar dúvidas" className="flex flex-wrap gap-2">{[["all","Todas"],["pending","Pendentes"],["answered","Respondidas"]].map(([key,label])=><Link key={key} href={"/student/duvidas?status="+key} aria-current={status===key?"page":undefined} className={"rounded-full px-4 py-2 text-xs font-bold "+(status===key?"bg-[#20d6a0] text-[#08283a]":"border border-white/10 text-slate-300")}>{label}</Link>)}</nav></div>
    {questionsError?<p className="mt-4 rounded-xl bg-red-500/15 p-4 text-sm text-red-200">Não foi possível carregar suas dúvidas.</p>:!questions?.length?<p className="mt-4 rounded-xl border border-dashed border-white/10 p-6 text-sm text-slate-400">Nenhuma dúvida encontrada.</p>:<div className="mt-4 space-y-3">{questions.map(q=><article key={q.id} className="rounded-2xl border border-white/10 bg-[#10283d] p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-bold text-[#69f0c4]">{q.subject_name} · {dt(q.created_at)}</p><h3 className="mt-2 font-bold">{q.title}</h3></div><span className={"rounded-full px-3 py-1 text-xs font-bold "+(q.status==="answered"?"bg-emerald-500/15 text-emerald-200":"bg-amber-300/10 text-amber-200")}>{q.status==="answered"?"Respondida":"Aguardando resposta"}</span></div><p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-slate-300">{q.question}</p>{q.answer?<div className="mt-4 rounded-xl border border-[#20d6a0]/20 bg-[#20d6a0]/10 p-4"><p className="text-xs font-bold text-[#69f0c4]">Resposta de {q.answered_by_name||"Monitor"} {q.answered_at?" · "+dt(q.answered_at):""}</p><p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-slate-100">{q.answer}</p></div>:null}</article>)}</div>}
    {lastPage>1?<div className="mt-5 flex items-center justify-between text-sm text-slate-400"><div>{page>1?<Link href={"/student/duvidas?status="+status+"&page="+(page-1)} className="text-[#69f0c4]">← Anterior</Link>:null}</div><span>Página {page} de {lastPage}</span><div>{page<lastPage?<Link href={"/student/duvidas?status="+status+"&page="+(page+1)} className="text-[#69f0c4]">Próxima →</Link>:null}</div></div>:null}
    </section>
  </div></main>;
}