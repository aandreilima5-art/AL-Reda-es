import Link from "next/link";
import ExamDownloads from "@/components/question-bank/exam-downloads";
import { redirect } from "next/navigation";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";
import { createExam } from "./actions";
import ExamEditor from "./exam-editor";
import type { SimuladoExam } from "@/components/simulado/types";

export default async function SimuladoExamsPage({searchParams}:{searchParams:Promise<{prova?:string}>}) {
  const s=await createSupabaseServerClient();
  const user=await getRequestUser();
  if(!user)redirect("/login");
  const [{data:profile},{data:monitor}]=await Promise.all([s.from("profiles").select("role").eq("id",user.id).maybeSingle(),s.from("accompaniment_monitor_profiles").select("is_enabled").eq("profile_id",user.id).maybeSingle()]);
  if(profile?.role!=="admin"&&monitor?.is_enabled!==true)redirect("/");
  const {prova}=await searchParams;
  const {data,error}=await s.from("simulado_exams").select("id,title,question_count,alternatives,questions,published,source_key,original_start").order("created_at",{ascending:false});
  const exams=(data||[]) as SimuladoExam[];
  const selected=exams.find(e=>e.id===prova);
  return <main className="min-h-screen bg-[#f5f6f1] text-[#20382d]"><div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
    <Link href={monitor?.is_enabled?"/acompanhamento-monitor":"/admin/acompanhamento"} className="text-sm font-semibold text-[#174638]">← Voltar à área de simulados</Link>
    <h1 className="mt-5 text-3xl font-semibold text-[#173f33]">Banco de provas</h1><Link href="/acompanhamento-monitor/conferencias" className="mt-2 inline-block text-sm font-semibold underline">Conferências automáticas dos alunos</Link>
    <p className="mt-2 max-w-3xl text-sm text-[#68756d]">As provas completas importadas pelo banco de questões aparecem automaticamente aqui com o gabarito e as anulações. O mesmo cadastro atende à conferência automática e às chamadas do monitor.</p>
    {error?<p role="alert" className="mt-5 rounded-xl bg-amber-50 p-4 text-sm text-amber-800">O banco de provas ainda não está disponível. Verifique a configuração da migração de simulados.</p>:<>
    <section className="mt-6 rounded-2xl border border-[#e1e7df] bg-white p-5"><h2 className="text-lg font-semibold">Configuração de nova prova</h2>
      <form action={createExam} className="mt-4 grid items-end gap-3 sm:grid-cols-[2fr_1fr_1fr_auto]">
        <label className="text-xs font-medium">Nome da prova<input required name="title" maxLength={180} placeholder="Ex.: ENEM 2026 — Dia 1" className="mt-1 w-full rounded-xl border px-3 py-3 text-sm"/></label>
        <label className="text-xs font-medium">Número de questões<input required name="count" type="number" min={1} max={300} defaultValue={90} className="mt-1 w-full rounded-xl border px-3 py-3 text-sm"/></label>
        <label className="text-xs font-medium">Alternativas<select name="alternatives" defaultValue="ABCDE" className="mt-1 w-full rounded-xl border bg-white px-3 py-3 text-sm"><option value="ABCD">A a D</option><option value="ABCDE">A a E</option></select></label><button className="rounded-xl bg-[#174638] px-4 py-3 text-sm font-semibold text-white">Cadastrar prova</button>
      </form>
    </section>
    <section className="mt-6"><h2 className="text-lg font-semibold">Provas cadastradas</h2>{exams.length?<div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{exams.map(e=><Link key={e.id} href={"/acompanhamento-monitor/provas?prova="+e.id} className={"rounded-xl border bg-white p-4 "+(selected?.id===e.id?"border-[#174638]":"border-[#e1e7df]")}><p className="font-semibold">{e.title}</p><p className="mt-1 text-xs text-[#68756d]">{e.question_count} questões · {e.published?"Publicada":"Rascunho"}{e.source_key?" · Integrada":""}{e.questions?.some(q=>q.answer==="X")?" · "+e.questions.filter(q=>q.answer==="X").length+" anuladas":""}</p></Link>)}</div>:<p className="mt-2 text-sm text-[#68756d]">Nenhuma prova cadastrada.</p>}</section>
    {selected?<><div className="mt-4">{selected.published&&<ExamDownloads id={selected.id} scope="official" cardOnly={!selected.source_key}/>}</div><ExamEditor key={selected.id+":"+selected.published} exam={selected}/></>:null}
    </>}
  </div></main>;
}
