import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { adjustStudentCredits } from "./actions";

export default async function AdminCreditsPage({ searchParams }: { searchParams: Promise<{ updated?: string }> }) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (me?.role !== "admin") redirect("/");

  const [{ data: students, error: studentsError }, { data: ledger, error: ledgerError }] = await Promise.all([
    supabase.from("profiles").select("id,full_name,created_at").eq("role", "student").order("full_name", { ascending: true }).limit(500),
    supabase.from("essay_credit_transactions").select("id,student_id,transaction_type,amount_delta,description,created_at").order("created_at", { ascending: false }).limit(150)
  ]);
  const balance = new Map<string, number>();
  for (const item of ledger || []) balance.set(item.student_id, (balance.get(item.student_id) || 0) + Number(item.amount_delta));
  const names = new Map((students || []).map(student => [student.id, student.full_name || "Aluno sem nome"]));
  const params = await searchParams;

  return <main className="min-h-screen bg-[#f5f6f1] text-[#20382d]">
    <header className="border-b border-[#e1e7df] bg-white"><div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-5"><Link href="/admin" className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#174638] text-sm font-semibold text-[#f3f1e9]">AM</span><span className="text-sm font-semibold text-[#174638]">Painel administrativo</span></Link><Link href="/admin" className="text-sm font-medium text-[#547365]">Voltar ao painel</Link></div></header>
    <div className="mx-auto max-w-7xl px-6 py-10">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#668173]">Gestão financeira</p><h1 className="mt-2 text-3xl font-semibold text-[#173f33]">Créditos de redação</h1><p className="mt-2 max-w-3xl text-sm leading-6 text-[#68756d]">Conceda créditos de cortesia ou faça ajustes justificados. Cada alteração fica registrada no extrato; o saldo não é editado diretamente.</p>
      {params.updated === "1" ? <p role="status" className="mt-5 rounded-xl bg-green-50 p-4 text-sm text-green-800">Ajuste de créditos registrado com sucesso.</p> : null}
      {studentsError ? <p className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-700">{studentsError.message}</p> : null}
      {ledgerError ? <p className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-700">{ledgerError.message}</p> : null}
      <section className="mt-8 rounded-2xl border border-[#e1e7df] bg-white p-6">
        <h2 className="text-lg font-semibold text-[#174638]">Saldo e concessão manual</h2>
        <div className="mt-5 space-y-4">{(students || []).map(student => <article key={student.id} className="rounded-xl border border-[#e6ebe5] p-4">
          <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-semibold text-[#174638]">{student.full_name || "Aluno sem nome"}</h3><p className="mt-1 text-xs text-[#879187]">Saldo atual: <strong className="text-[#477763]">{balance.get(student.id) || 0} crédito(s)</strong></p></div></div>
          <form action={adjustStudentCredits} className="mt-4 grid gap-3 sm:grid-cols-[1fr_2fr_auto]">
            <input type="hidden" name="student_id" value={student.id}/>
            <label className="text-xs font-medium text-[#53645a]">Quantidade (+ concede / − remove)<input name="credits_delta" type="number" min="-500" max="500" step="1" required placeholder="Ex.: 3 ou -1" className="mt-1 w-full rounded-lg border border-[#dce4dc] px-3 py-2 text-sm"/></label>
            <label className="text-xs font-medium text-[#53645a]">Motivo do ajuste<input name="reason" required minLength={4} maxLength={240} placeholder="Ex.: créditos de cortesia para teste" className="mt-1 w-full rounded-lg border border-[#dce4dc] px-3 py-2 text-sm"/></label>
            <button className="self-end rounded-lg bg-[#174638] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#205b49]">Registrar ajuste</button>
          </form>
        </article>)}</div>
        {!students?.length && !studentsError ? <p className="text-sm text-[#68756d]">Nenhum aluno cadastrado.</p> : null}
      </section>
      <section className="mt-9"><h2 className="text-xl font-semibold text-[#174638]">Extrato recente</h2><div className="mt-4 overflow-hidden rounded-2xl border border-[#e1e7df] bg-white">{(ledger || []).length ? <div className="divide-y divide-[#e8ece6]">{(ledger || []).map(item => <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 p-4"><div><p className="text-sm font-semibold text-[#174638]">{names.get(item.student_id) || "Aluno"}</p><p className="mt-1 text-xs text-[#68756d]">{item.description}</p><p className="mt-1 text-xs text-[#89948b]">{new Date(item.created_at).toLocaleString("pt-BR", { timeZone: "America/Recife" })} · {item.transaction_type}</p></div><span className={item.amount_delta > 0 ? "rounded-full bg-green-50 px-3 py-1.5 text-sm font-semibold text-green-800" : "rounded-full bg-red-50 px-3 py-1.5 text-sm font-semibold text-red-700"}>{item.amount_delta > 0 ? "+" : ""}{item.amount_delta}</span></div>)}</div> : <p className="p-6 text-sm text-[#68756d]">Ainda não há movimentações de créditos.</p>}</div></section>
    </div>
  </main>;
}
