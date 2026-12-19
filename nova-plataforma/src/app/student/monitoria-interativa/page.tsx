import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { submitInteractiveQuestion } from "./actions";

function dateLabel(value: string) {
  return new Date(value).toLocaleString("pt-BR", {
    timeZone: "America/Recife", weekday: "long", day: "2-digit",
    month: "long", hour: "2-digit", minute: "2-digit"
  });
}

export default async function StudentInteractiveMonitoringPage({
  searchParams
}: { searchParams: Promise<{ sent?: string; error?: string }> }) {
  const params = await searchParams;
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (profile?.role !== "student") redirect("/");

  await supabase.rpc("sync_interactive_monitoring_weekly_sessions");

  const [{ data: sessions, error: sessionsError }, { data: ledger, error: ledgerError }, { data: questions }] = await Promise.all([
    supabase.from("interactive_monitoring_sessions")
      .select("id,title,description,starts_at,ends_at,status,profiles:created_by(full_name)")
      .eq("status", "scheduled").gt("starts_at", new Date().toISOString())
      .order("starts_at", { ascending: true }),
    supabase.from("interactive_monitoring_wallet_transactions")
      .select("amount_delta").eq("student_id", user.id),
    supabase.from("interactive_monitoring_questions")
      .select("id,question,status,answer,created_at,interactive_monitoring_sessions(title,starts_at)")
      .eq("student_id", user.id).order("created_at", { ascending: false }).limit(100)
  ]);
  const balance = (ledger || []).reduce((sum, row) => sum + Number(row.amount_delta), 0);

  return <main className="min-h-screen bg-[#f5f6f1] px-5 py-10 text-[#20382d]">
    <div className="mx-auto max-w-5xl">
      <Link href="/student" className="text-sm font-semibold text-[#26745a]">← Área do aluno</Link>
      <p className="mt-7 text-xs font-bold uppercase tracking-[.2em] text-[#8068b4]">Tire suas dúvidas ao vivo</p>
      <h1 className="mt-2 text-3xl font-semibold text-[#173f33]">Monitoria interativa</h1>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-[#68756d]">Envie sua pergunta antes da sessão para que o monitor possa preparar a resposta. Assistir e participar da sessão é gratuito; somente o envio antecipado de cada pergunta consome crédito.</p>
      <section className="mt-6 rounded-2xl border border-[#e4dcf0] bg-white p-5">
        <p className="text-sm text-[#68756d]">Seus créditos disponíveis</p>
        <p className="mt-1 text-4xl font-bold text-[#7656a8]">{Math.max(0, balance)}</p>
        <p className="mt-1 text-xs text-[#879187]">Cada pergunta enviada consome exatamente 1 crédito.</p>
      </section>
      {params.sent === "1" ? <p role="status" className="mt-5 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">Pergunta enviada! Um crédito foi utilizado.</p> : null}
      {params.error === "send" ? <p role="alert" className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-800">Não foi possível enviar. Confira seu saldo e se a sessão ainda está recebendo perguntas.</p> : null}
      {params.error === "invalid" ? <p role="alert" className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-800">Escreva uma pergunta com pelo menos 5 caracteres.</p> : null}
      {sessionsError || ledgerError ? <p className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-800">Não foi possível carregar as sessões ou seus créditos.</p> : null}
      <section className="mt-9">
        <h2 className="text-xl font-semibold text-[#174638]">Sessões que estão recebendo perguntas</h2>
        {sessions?.length ? <div className="mt-4 grid gap-4 md:grid-cols-2">{sessions.map((session: any) => <article key={session.id} className="rounded-2xl border border-[#e1e7df] bg-white p-5">
          <p className="text-xs font-bold uppercase tracking-wide text-[#8068b4]">Próxima sessão</p>
          <h3 className="mt-2 text-lg font-semibold text-[#174638]">{session.title}</h3>
          <p className="mt-2 text-sm text-[#68756d]">{dateLabel(session.starts_at)}</p>
          <p className="mt-1 text-xs text-[#879187]">Monitor: {session.profiles?.full_name || "Monitor da sessão"}</p>
          {session.description ? <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-[#53645a]">{session.description}</p> : null}
          <form action={submitInteractiveQuestion} className="mt-4 border-t border-[#edf0eb] pt-4">
            <input type="hidden" name="session_id" value={session.id}/>
            <label className="text-sm font-semibold text-[#174638]">Qual é a sua dúvida?</label>
            <textarea name="question" required minLength={5} maxLength={2000} rows={4} placeholder="Explique sua dúvida com o máximo de contexto possível..." className="mt-2 w-full rounded-xl border border-[#dce4dc] px-3 py-3 text-sm outline-none focus:border-[#8068b4]"/>
            <button disabled={balance < 1} className="mt-3 w-full rounded-xl bg-[#7656a8] px-4 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:bg-gray-300">Enviar pergunta · 1 crédito</button>
            {balance < 1 ? <p className="mt-2 text-xs text-amber-700">Você está sem créditos. Consulte os planos para adquirir mais.</p> : null}
          </form>
        </article>)}</div> : <p className="mt-4 rounded-xl border border-dashed border-[#cbd8cd] bg-white p-6 text-sm text-[#68756d]">Nenhuma sessão está recebendo perguntas neste momento. Volte mais tarde para consultar a programação.</p>}
      </section>
      <section className="mt-10">
        <h2 className="text-xl font-semibold text-[#174638]">Minhas perguntas</h2>
        <div className="mt-4 space-y-3">{(questions || []).map((item: any) => <article key={item.id} className="rounded-xl border border-[#e1e7df] bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs font-semibold uppercase tracking-wide text-[#8068b4]">{item.interactive_monitoring_sessions?.title || "Sessão"}</p><span className={"rounded-full px-3 py-1 text-xs font-semibold " + (item.status === "answered" ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800")}>{item.status === "answered" ? "Respondida" : "Aguardando resposta"}</span></div>
          <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-[#34483c]">{item.question}</p>
          {item.answer ? <div className="mt-3 rounded-xl bg-[#f5f2fa] p-4"><p className="text-xs font-bold uppercase tracking-wide text-[#7656a8]">Resposta do monitor</p><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[#403653]">{item.answer}</p></div> : null}
        </article>)}
        {!questions?.length ? <p className="text-sm text-[#68756d]">Você ainda não enviou perguntas.</p> : null}</div>
      </section>
    </div>
  </main>;
}
