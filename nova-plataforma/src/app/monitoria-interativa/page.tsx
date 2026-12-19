import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { answerInteractiveQuestion, createInteractiveSession } from "./actions";

function dateTimeLocal(value?: string) {
  if (!value) return "";
  const date = new Date(value);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

export default async function InteractiveMonitoringPanel({
  searchParams
}: { searchParams: Promise<{ saved?: string; answered?: string; error?: string }> }) {
  const params = await searchParams;
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const [{ data: profile }, { data: access }] = await Promise.all([
    supabase.from("profiles").select("full_name,role").eq("id", user.id).single(),
    supabase.from("corrector_profiles").select("profile_id").eq("profile_id", user.id).maybeSingle()
  ]);
  if (profile?.role !== "corrector" || !access?.profile_id) redirect("/");
  const { data: sessions, error } = await supabase.from("interactive_monitoring_sessions")
    .select("id,title,description,starts_at,ends_at,status,interactive_monitoring_questions(id,student_id,question,status,answer,created_at,profiles:student_id(full_name))")
    .eq("created_by", user.id).order("starts_at", { ascending: false }).limit(50);

  return <main className="min-h-screen bg-[#f5f6f1] px-5 py-10 text-[#20382d]">
    <div className="mx-auto max-w-6xl">
      <Link href="/" className="text-sm font-semibold text-[#26745a]">← Área profissional</Link>
      <p className="mt-7 text-xs font-bold uppercase tracking-[.2em] text-[#8068b4]">Painel do monitor</p>
      <h1 className="mt-2 text-3xl font-semibold text-[#173f33]">Monitoria interativa</h1>
      <p className="mt-2 text-sm text-[#68756d]">Olá, {profile?.full_name || "monitor"}. Crie sessões e organize as dúvidas antecipadas dos alunos.</p>
      {params.saved === "1" ? <p className="mt-4 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">Sessão criada.</p> : null}
      {params.answered === "1" ? <p className="mt-4 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">Resposta registrada e disponibilizada ao aluno.</p> : null}
      {params.error ? <p className="mt-4 rounded-xl bg-red-50 p-4 text-sm text-red-800">Não foi possível concluir a operação. Confira os campos e tente novamente.</p> : null}
      <section className="mt-8 rounded-2xl border border-[#e1e7df] bg-white p-6">
        <h2 className="text-lg font-semibold text-[#174638]">Criar nova sessão</h2>
        <form action={createInteractiveSession} className="mt-4 grid gap-4 md:grid-cols-2">
          <label className="text-sm font-medium text-[#53645a] md:col-span-2">Título da sessão<input name="title" required minLength={3} maxLength={140} placeholder="Ex.: Repertório sociocultural e argumentação" className="mt-1 w-full rounded-xl border border-[#dce4dc] px-3 py-3"/></label>
          <label className="text-sm font-medium text-[#53645a]">Início<input name="starts_at" type="datetime-local" required className="mt-1 w-full rounded-xl border border-[#dce4dc] px-3 py-3"/></label>
          <label className="text-sm font-medium text-[#53645a]">Término<input name="ends_at" type="datetime-local" required className="mt-1 w-full rounded-xl border border-[#dce4dc] px-3 py-3"/></label>
          <label className="text-sm font-medium text-[#53645a] md:col-span-2">Descrição e orientações (opcional)<textarea name="description" rows={3} maxLength={2000} placeholder="Informe o tema, o que será discutido e orientações para os alunos." className="mt-1 w-full rounded-xl border border-[#dce4dc] px-3 py-3"/></label>
          <div className="md:col-span-2"><button className="rounded-xl bg-[#7656a8] px-5 py-3 text-sm font-semibold text-white">Publicar sessão</button></div>
        </form>
      </section>
      <section className="mt-10">
        <h2 className="text-xl font-semibold text-[#174638]">Minhas sessões e perguntas</h2>
        {error ? <p className="mt-4 text-sm text-red-700">{error.message}</p> : null}
        <div className="mt-4 space-y-5">{(sessions || []).map((session: any) => {
          const questions = [...(session.interactive_monitoring_questions || [])].sort((a: any,b: any) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
          return <article key={session.id} className="rounded-2xl border border-[#e1e7df] bg-white p-5">
            <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-lg font-semibold text-[#174638]">{session.title}</h3><p className="mt-1 text-sm text-[#68756d]">{new Date(session.starts_at).toLocaleString("pt-BR",{timeZone:"America/Recife"})} · {new Date(session.ends_at).toLocaleTimeString("pt-BR",{timeZone:"America/Recife",hour:"2-digit",minute:"2-digit"})}</p>{session.description ? <p className="mt-2 whitespace-pre-wrap text-sm text-[#68756d]">{session.description}</p> : null}</div><span className="rounded-full bg-[#f2edf9] px-3 py-1 text-xs font-semibold text-[#7656a8]">{questions.length} pergunta(s)</span></div>
            <div className="mt-5 space-y-3">{questions.map((q: any, index: number) => <div key={q.id} className="rounded-xl border border-[#e8e2f0] bg-[#fcfbfe] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-semibold text-[#34483c]">{q.profiles?.full_name || "Aluno"} · Pergunta {index + 1}</p><span className={"rounded-full px-2.5 py-1 text-[11px] font-semibold " + (q.status === "answered" ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800")}>{q.status === "answered" ? "Respondida" : "Pendente"}</span></div>
              <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-[#53645a]">{q.question}</p>
              {q.status === "answered" ? <div className="mt-3 rounded-lg bg-[#f2edf9] p-3"><p className="text-xs font-bold uppercase text-[#7656a8]">Resposta registrada</p><p className="mt-1 whitespace-pre-wrap text-sm text-[#403653]">{q.answer}</p></div> : <form action={answerInteractiveQuestion} className="mt-3"><input type="hidden" name="question_id" value={q.id}/><textarea name="answer" required minLength={2} maxLength={4000} rows={3} placeholder="Escreva a resposta para o aluno..." className="w-full rounded-lg border border-[#dce4dc] p-3 text-sm"/><button className="mt-2 rounded-lg bg-[#7656a8] px-4 py-2.5 text-sm font-semibold text-white">Registrar resposta</button></form>}
            </div>)}
            {!questions.length ? <p className="rounded-lg bg-[#f8f9f6] p-4 text-sm text-[#879187]">Nenhuma pergunta enviada para esta sessão ainda.</p> : null}</div>
          </article>;
        })}
        {!sessions?.length && !error ? <p className="rounded-xl border border-dashed border-[#cbd8cd] bg-white p-6 text-sm text-[#68756d]">Você ainda não criou sessões.</p> : null}</div>
      </section>
    </div>
  </main>;
}
