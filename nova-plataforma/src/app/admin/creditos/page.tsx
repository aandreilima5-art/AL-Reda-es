import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { adjustStudentCredits, setStudentMonitoringLimit, adjustStudentAccompanimentCredits, adjustStudentPrivateLessonCredits, adjustStudentInteractiveMonitoringCredits, adjustStudentMentorshipCredits } from "./actions";

export default async function AdminCreditsPage({ searchParams }: { searchParams: Promise<{ updated?: string; limit_updated?: string; accompaniment_updated?: string; private_lesson_updated?: string; interactive_monitoring_updated?: string; mentorship_updated?: string }> }) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (me?.role !== "admin") redirect("/");

  const [{ data: students, error: studentsError }, { data: ledger, error: ledgerError }, { data: monitoringLedger, error: monitoringError }, { data: accompanimentLedger, error: accompanimentError }, { data: privateLessonLedger, error: privateLessonError }, { data: interactiveLedger, error: interactiveError }, { data: mentorshipLedger, error: mentorshipError }] = await Promise.all([
    supabase.from("profiles").select("id,full_name,created_at").eq("role", "student").order("full_name", { ascending: true }).limit(500),
    supabase.from("essay_credit_transactions").select("id,student_id,transaction_type,amount_delta,description,created_at").order("created_at", { ascending: false }).limit(5000),
    supabase.from("monitoring_credit_transactions").select("student_id,amount_delta,transaction_type").limit(10000),
    supabase.from("accompaniment_wallet_transactions").select("id,student_id,amount_delta,transaction_type,description,created_at").order("created_at",{ascending:false}).limit(5000),
    supabase.from("private_lesson_wallet_transactions").select("id,student_id,amount_delta,transaction_type,description,created_at").order("created_at",{ascending:false}).limit(5000),
    supabase.from("interactive_monitoring_wallet_transactions").select("id,student_id,amount_delta,transaction_type,description,created_at").order("created_at",{ascending:false}).limit(5000),
    supabase.from("mentorship_credit_transactions").select("id,student_id,amount_delta,transaction_type,description,created_at").order("created_at",{ascending:false}).limit(5000)
  ]);
  const balance = new Map<string, number>();
  for (const item of ledger || []) balance.set(item.student_id, (balance.get(item.student_id) || 0) + Number(item.amount_delta));
  const monitoringLimit = new Map<string, number>();
  for (const item of monitoringLedger || []) monitoringLimit.set(item.student_id, (monitoringLimit.get(item.student_id) || 0) + Number(item.amount_delta));
  const monitoringBookings = new Map<string, number>();
  for (const item of monitoringLedger || []) {
    if (item.transaction_type === "booking") monitoringBookings.set(item.student_id, (monitoringBookings.get(item.student_id) || 0) + Math.abs(Number(item.amount_delta)));
  }
  const accompanimentBalance = new Map<string, number>();
  for (const item of accompanimentLedger || []) accompanimentBalance.set(item.student_id, (accompanimentBalance.get(item.student_id) || 0) + Number(item.amount_delta));
  const privateLessonBalance = new Map<string, number>();
  for (const item of privateLessonLedger || []) privateLessonBalance.set(item.student_id, (privateLessonBalance.get(item.student_id) || 0) + Number(item.amount_delta));
  const interactiveBalance = new Map<string, number>();
  for (const item of interactiveLedger || []) interactiveBalance.set(item.student_id, (interactiveBalance.get(item.student_id) || 0) + Number(item.amount_delta));
  const mentorshipBalance = new Map<string, number>();
  for (const item of mentorshipLedger || []) mentorshipBalance.set(item.student_id, (mentorshipBalance.get(item.student_id) || 0) + Number(item.amount_delta));
  const names = new Map((students || []).map(student => [student.id, student.full_name || "Aluno sem nome"]));
  const params = await searchParams;

  return <main className="min-h-screen bg-[#f5f6f1] text-[#20382d]">
    <header className="border-b border-[#e1e7df] bg-white"><div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-5"><Link href="/admin" className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#174638] text-sm font-semibold text-[#f3f1e9]">AM</span><span className="text-sm font-semibold text-[#174638]">Painel administrativo</span></Link><Link href="/admin" className="text-sm font-medium text-[#547365]">Voltar ao painel</Link></div></header>
    <div className="mx-auto max-w-7xl px-6 py-10">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#668173]">Gestão financeira</p><h1 className="mt-2 text-3xl font-semibold text-[#173f33]">Créditos e limite de monitorias</h1><p className="mt-2 max-w-3xl text-sm leading-6 text-[#68756d]">Correção, monitoria de redação, acompanhamento de simulados e mentoria possuem carteiras independentes. Você pode conceder ou retirar créditos de acompanhamento manualmente.</p>
      {params.updated === "1" ? <p role="status" className="mt-5 rounded-xl bg-green-50 p-4 text-sm text-green-800">Ajuste de créditos registrado com sucesso.</p> : null}
      {params.limit_updated === "1" ? <p role="status" className="mt-5 rounded-xl bg-green-50 p-4 text-sm text-green-800">Limite de monitorias atualizado com sucesso.</p> : null}
      {params.accompaniment_updated === "1" ? <p role="status" className="mt-5 rounded-xl bg-green-50 p-4 text-sm text-green-800">Créditos de acompanhamento ajustados com sucesso.</p> : null}
      {params.private_lesson_updated === "1" ? <p role="status" className="mt-5 rounded-xl bg-green-50 p-4 text-sm text-green-800">Créditos de aula particular ajustados com sucesso.</p> : null}
      {params.interactive_monitoring_updated === "1" ? <p role="status" className="mt-5 rounded-xl bg-green-50 p-4 text-sm text-green-800">Créditos de monitoria interativa ajustados com sucesso.</p> : null}
      {params.mentorship_updated === "1" ? <p role="status" className="mt-5 rounded-xl bg-green-50 p-4 text-sm text-green-800">Créditos de mentoria ajustados com sucesso.</p> : null}
      {studentsError ? <p className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-700">{studentsError.message}</p> : null}
      {ledgerError || monitoringError || accompanimentError || privateLessonError || interactiveError || mentorshipError ? <p className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-700">Não foi possível carregar todos os extratos de créditos.</p> : null}
      <section className="mt-8 rounded-2xl border border-[#e1e7df] bg-white p-6">
        <h2 className="text-lg font-semibold text-[#174638]">Saldo e limites por aluno</h2>
        <div className="mt-5 space-y-4">{(students || []).map(student => <article key={student.id} className="rounded-xl border border-[#e6ebe5] p-4">
          <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-semibold text-[#174638]">{student.full_name || "Aluno sem nome"}</h3><p className="mt-1 text-xs text-[#879187]">Créditos de correção: <strong className="text-[#477763]">{balance.get(student.id) || 0} crédito(s)</strong> · Acompanhamento de simulados: <strong className="text-[#477763]">{accompanimentBalance.get(student.id) || 0}</strong> · Mentoria: <strong className="text-[#477763]">{mentorshipBalance.get(student.id) || 0}</strong> · Aula particular: <strong className="text-[#477763]">{privateLessonBalance.get(student.id) || 0}</strong> · Monitoria interativa: <strong className="text-[#477763]">{interactiveBalance.get(student.id) || 0}</strong> · Limite máximo: <strong className="text-[#477763]">{(monitoringLimit.get(student.id) || 0) + (monitoringBookings.get(student.id) || 0)}</strong> · Agendadas: <strong className="text-[#477763]">{monitoringBookings.get(student.id) || 0}</strong> · Restantes: <strong className="text-[#477763]">{monitoringLimit.get(student.id) || 0}</strong></p></div></div>
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <form action={adjustStudentAccompanimentCredits} className="grid gap-3 rounded-xl bg-[#f7f9f6] p-4 lg:col-span-2">
              <input type="hidden" name="student_id" value={student.id}/>
              <p className="text-xs font-semibold uppercase tracking-wide text-[#668173]">Ajustar créditos de acompanhamento de simulados</p>
              <div className="grid gap-3 sm:grid-cols-2"><label className="text-xs font-medium text-[#53645a]">Quantidade (+ concede / − remove)<input name="accompaniment_credits_delta" type="number" min="-500" max="500" step="1" required placeholder="Ex.: 2 ou -1" className="mt-1 w-full rounded-lg border border-[#dce4dc] px-3 py-2 text-sm"/></label><label className="text-xs font-medium text-[#53645a]">Motivo<input name="accompaniment_reason" required minLength={4} maxLength={240} placeholder="Ex.: cortesia por participação" className="mt-1 w-full rounded-lg border border-[#dce4dc] px-3 py-2 text-sm"/></label></div>
              <button className="rounded-lg bg-[#315e49] px-4 py-2.5 text-sm font-semibold text-white">Registrar ajuste de acompanhamento</button>
            </form>
            <form action={adjustStudentMentorshipCredits} className="grid gap-3 rounded-xl bg-[#f7f9f6] p-4">
              <input type="hidden" name="student_id" value={student.id}/>
              <p className="text-xs font-semibold uppercase tracking-wide text-[#668173]">Ajustar créditos de mentoria</p>
              <label className="text-xs font-medium text-[#53645a]">Quantidade (+ concede / − remove)<input name="mentorship_credits_delta" type="number" min="-500" max="500" step="1" required placeholder="Ex.: 2 ou -1" className="mt-1 w-full rounded-lg border border-[#dce4dc] px-3 py-2 text-sm"/></label>
              <label className="text-xs font-medium text-[#53645a]">Motivo<input name="mentorship_reason" required minLength={4} maxLength={240} placeholder="Motivo do ajuste" className="mt-1 w-full rounded-lg border border-[#dce4dc] px-3 py-2 text-sm"/></label>
              <button className="rounded-lg bg-[#315e49] px-4 py-2.5 text-sm font-semibold text-white">Registrar ajuste de mentoria</button>
            </form>
            <form action={adjustStudentPrivateLessonCredits} className="grid gap-3 rounded-xl bg-[#f7f9f6] p-4">
              <input type="hidden" name="student_id" value={student.id}/>
              <p className="text-xs font-semibold uppercase tracking-wide text-[#668173]">Ajustar créditos de aula particular</p>
              <label className="text-xs font-medium text-[#53645a]">Quantidade (+ concede / − remove)<input name="private_lesson_credits_delta" type="number" min="-500" max="500" step="1" required placeholder="Ex.: 2 ou -1" className="mt-1 w-full rounded-lg border border-[#dce4dc] px-3 py-2 text-sm"/></label>
              <label className="text-xs font-medium text-[#53645a]">Motivo<input name="private_lesson_reason" required minLength={4} maxLength={240} placeholder="Motivo do ajuste" className="mt-1 w-full rounded-lg border border-[#dce4dc] px-3 py-2 text-sm"/></label>
              <button className="rounded-lg bg-[#315e49] px-4 py-2.5 text-sm font-semibold text-white">Registrar ajuste de aula particular</button>
            </form>
            <form action={adjustStudentInteractiveMonitoringCredits} className="grid gap-3 rounded-xl bg-[#f7f9f6] p-4">
              <input type="hidden" name="student_id" value={student.id}/>
              <p className="text-xs font-semibold uppercase tracking-wide text-[#668173]">Ajustar créditos de monitoria interativa</p>
              <label className="text-xs font-medium text-[#53645a]">Quantidade (+ concede / − remove)<input name="interactive_monitoring_credits_delta" type="number" min="-500" max="500" step="1" required placeholder="Ex.: 2 ou -1" className="mt-1 w-full rounded-lg border border-[#dce4dc] px-3 py-2 text-sm"/></label>
              <label className="text-xs font-medium text-[#53645a]">Motivo<input name="interactive_monitoring_reason" required minLength={4} maxLength={240} placeholder="Motivo do ajuste" className="mt-1 w-full rounded-lg border border-[#dce4dc] px-3 py-2 text-sm"/></label>
              <button className="rounded-lg bg-[#315e49] px-4 py-2.5 text-sm font-semibold text-white">Registrar ajuste de monitoria interativa</button>
            </form>
            <form action={adjustStudentCredits} className="grid gap-3">
              <input type="hidden" name="student_id" value={student.id}/>
              <p className="text-xs font-semibold uppercase tracking-wide text-[#668173]">Ajustar saldo total</p>
              <label className="text-xs font-medium text-[#53645a]">Quantidade (+ concede / − remove)<input name="credits_delta" type="number" min="-500" max="500" step="1" required placeholder="Ex.: 10 ou -1" className="mt-1 w-full rounded-lg border border-[#dce4dc] px-3 py-2 text-sm"/></label>
              <label className="text-xs font-medium text-[#53645a]">Motivo<input name="reason" required minLength={4} maxLength={240} placeholder="Ex.: créditos de cortesia" className="mt-1 w-full rounded-lg border border-[#dce4dc] px-3 py-2 text-sm"/></label>
              <button className="rounded-lg bg-[#174638] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#205b49]">Registrar ajuste de créditos</button>
            </form>
            <form action={setStudentMonitoringLimit} className="grid gap-3 border-t border-[#e8ece6] pt-4 lg:border-l lg:border-t-0 lg:pl-4 lg:pt-0">
              <input type="hidden" name="student_id" value={student.id}/>
              <p className="text-xs font-semibold uppercase tracking-wide text-[#668173]">Definir limite máximo de monitorias</p>
              <label className="text-xs font-medium text-[#53645a]">Número máximo de agendamentos<input name="monitoring_limit" type="number" min="0" max="500" step="1" required defaultValue={(monitoringLimit.get(student.id) || 0) + (monitoringBookings.get(student.id) || 0)} className="mt-1 w-full rounded-lg border border-[#dce4dc] px-3 py-2 text-sm"/></label>
              <label className="text-xs font-medium text-[#53645a]">Motivo da alteração<input name="monitoring_reason" required minLength={4} maxLength={240} placeholder="Ex.: pacote com 3 monitorias" className="mt-1 w-full rounded-lg border border-[#dce4dc] px-3 py-2 text-sm"/></label>
              <button className="rounded-lg border border-[#174638] bg-white px-4 py-2.5 text-sm font-semibold text-[#174638] hover:bg-[#f2f6f2]">Salvar limite de monitorias</button>
            </form>
          </div>
        </article>)}</div>
        {!students?.length && !studentsError ? <p className="text-sm text-[#68756d]">Nenhum aluno cadastrado.</p> : null}
      </section>
      <section className="mt-9"><h2 className="text-xl font-semibold text-[#174638]">Extrato recente de créditos</h2><div className="mt-4 overflow-hidden rounded-2xl border border-[#e1e7df] bg-white">{(ledger || []).length ? <div className="divide-y divide-[#e8ece6]">{(ledger || []).slice(0,150).map(item => <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 p-4"><div><p className="text-sm font-semibold text-[#174638]">{names.get(item.student_id) || "Aluno"}</p><p className="mt-1 text-xs text-[#68756d]">{item.description}</p><p className="mt-1 text-xs text-[#89948b]">{new Date(item.created_at).toLocaleString("pt-BR", { timeZone: "America/Recife" })} · {item.transaction_type}</p></div><span className={item.amount_delta > 0 ? "rounded-full bg-green-50 px-3 py-1.5 text-sm font-semibold text-green-800" : "rounded-full bg-red-50 px-3 py-1.5 text-sm font-semibold text-red-700"}>{item.amount_delta > 0 ? "+" : ""}{item.amount_delta}</span></div>)}</div> : <p className="p-6 text-sm text-[#68756d]">Ainda não há movimentações de créditos.</p>}</div></section>
    </div>
  </main>;
}