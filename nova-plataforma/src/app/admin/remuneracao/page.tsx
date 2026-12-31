import { getRequestRoleProfile } from "@/lib/workspace-context";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";
import { markCorrectorEarningPaid } from "./actions";

const money = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export default async function AdminRemunerationPage() {
  const supabase = await createSupabaseServerClient();
  const user=await getRequestUser();
  if (!user) redirect("/login");
  const me=await getRequestRoleProfile(user.id);
  if (me?.role !== "admin") redirect("/");

  const { data: earnings, error } = await supabase.from("corrector_earnings")
    .select("id,corrector_id,amount_snapshot,currency,earned_at,paid_at,payment_reference,payment_notes,correction_id")
    .order("earned_at", { ascending: false });

  if (error) {
    return <main className="min-h-screen bg-[#f5f6f1] p-8 text-[#20382d]"><Link href="/admin" className="text-sm text-[#547365]">← Painel administrativo</Link><div data-rsa-page-title="cluster"><h1 className="mt-6 text-3xl font-semibold">Remuneração da equipe</h1></div><p className="mt-4 rounded-xl bg-white p-5 text-sm text-red-700">Não foi possível carregar os lançamentos: {error.message}. Verifique se a migration de controle de pagamentos foi aplicada.</p></main>;
  }

  const rows = earnings || [];
  const ids = [...new Set(rows.map(row => row.corrector_id))];
  const correctionIds = [...new Set(rows.map(row => row.correction_id))];
  const [{ data: correctorProfiles }, { data: corrections }] = await Promise.all([
    ids.length ? supabase.from("corrector_profiles").select("profile_id,profiles!corrector_profiles_profile_id_fkey(full_name)").in("profile_id", ids) : Promise.resolve({ data: [] as any[] }),
    correctionIds.length ? supabase.from("essay_corrections").select("id,essay_id,completed_at").in("id", correctionIds) : Promise.resolve({ data: [] as any[] })
  ]);
  const essayIds = [...new Set((corrections || []).map(row => row.essay_id))];
  const { data: essays } = essayIds.length ? await supabase.from("essays").select("id,title").in("id", essayIds) : { data: [] as any[] };
  const names = new Map((correctorProfiles || []).map((row: any) => [row.profile_id, row.profiles?.full_name || "Contribuinte sem nome"]));
  const correctionMap = new Map((corrections || []).map(row => [row.id, row]));
  const essayMap = new Map((essays || []).map(row => [row.id, row.title || "Redação sem título"]));
  const pending = rows.filter(row => !row.paid_at);
  const paid = rows.filter(row => !!row.paid_at);
  const pendingTotal = pending.reduce((sum, row) => sum + Number(row.amount_snapshot), 0);
  const paidTotal = paid.reduce((sum, row) => sum + Number(row.amount_snapshot), 0);
  const grouped = ids.map(id => {
    const personRows = rows.filter(row => row.corrector_id === id);
    return { id, name: names.get(id) || "Contribuinte sem nome", pending: personRows.filter(row => !row.paid_at).reduce((sum, row) => sum + Number(row.amount_snapshot), 0), paid: personRows.filter(row => !!row.paid_at).reduce((sum, row) => sum + Number(row.amount_snapshot), 0), count: personRows.length };
  }).sort((a, b) => b.pending - a.pending);

  return <main className="min-h-screen bg-[#f5f6f1] text-[#20382d]">
    <header className="border-b border-[#e1e7df] bg-white"><div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-5"><Link href="/admin" className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#174638] text-sm font-semibold text-[#f3f1e9]">AM</span><span className="text-sm font-semibold text-[#174638]">Painel administrativo</span></Link><Link href="/admin" className="text-sm font-medium text-[#547365]">Voltar ao painel</Link></div></header>
    <div className="mx-auto max-w-7xl px-6 py-10">
      <div data-rsa-page-title="cluster"><p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#668173]">Financeiro · Equipe</p><h1 className="mt-2 text-3xl font-semibold text-[#173f33]">Remuneração dos contribuintes</h1><p className="mt-2 max-w-3xl text-sm leading-6 text-[#68756d]">Acompanhe os valores gerados por correções concluídas, confira o saldo de cada corretor e registre cada pagamento realizado. Os valores são preservados conforme a tarifa vigente na conclusão.</p></div>
      <section className="mt-8 grid gap-4 sm:grid-cols-3">
        <article className="rounded-2xl border border-[#e1e7df] bg-white p-5"><p className="text-xs font-medium text-[#718077]">A pagar</p><p className="mt-2 text-2xl font-semibold text-[#174638]">{money(pendingTotal)}</p><p className="mt-1 text-xs text-[#849087]">{pending.length} correções pendentes</p></article>
        <article className="rounded-2xl border border-[#e1e7df] bg-white p-5"><p className="text-xs font-medium text-[#718077]">Já pago</p><p className="mt-2 text-2xl font-semibold text-[#315e49]">{money(paidTotal)}</p><p className="mt-1 text-xs text-[#849087]">{paid.length} pagamentos registrados</p></article>
        <article className="rounded-2xl border border-[#e1e7df] bg-white p-5"><p className="text-xs font-medium text-[#718077]">Contribuintes</p><p className="mt-2 text-2xl font-semibold text-[#174638]">{ids.length}</p><p className="mt-1 text-xs text-[#849087]">Com remuneração lançada</p></article>
      </section>
      <section className="mt-8 rounded-2xl border border-[#e1e7df] bg-white p-6"><h2 className="text-lg font-semibold text-[#174638]">Resumo por contribuinte</h2>{grouped.length ? <div className="mt-4 divide-y divide-[#edf0eb]">{grouped.map(person => <div key={person.id} className="flex flex-wrap items-center justify-between gap-3 py-4"><div><p className="font-semibold text-[#294b3b]">{person.name}</p><p className="mt-1 text-xs text-[#849087]">{person.count} correções concluídas</p></div><div className="flex gap-6 text-right"><div><p className="text-[11px] text-[#849087]">A pagar</p><p className="font-semibold text-[#174638]">{money(person.pending)}</p></div><div><p className="text-[11px] text-[#849087]">Pago</p><p className="font-semibold text-[#547365]">{money(person.paid)}</p></div></div></div>)}</div> : <p className="mt-4 text-sm text-[#7b887f]">Ainda não há remunerações registradas.</p>}</section>
      <section className="mt-8"><div className="mb-4 flex flex-wrap items-end justify-between gap-2"><div><h2 className="text-lg font-semibold text-[#174638]">Lançamentos individuais</h2><p className="mt-1 text-sm text-[#7b887f]">Registre o pagamento somente depois de realizá-lo.</p></div><Link href="/admin/corretores" className="text-sm font-semibold text-[#315e49]">Configurar tarifas →</Link></div>
        {rows.length ? <div className="space-y-3">{rows.map(row => { const correction = correctionMap.get(row.correction_id); const title = correction ? essayMap.get(correction.essay_id) : "Redação"; return <article key={row.id} className="rounded-2xl border border-[#e1e7df] bg-white p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="font-semibold text-[#174638]">{names.get(row.corrector_id) || "Contribuinte sem nome"}</p><p className="mt-1 text-sm text-[#64756a]">{title || "Redação sem título"}</p><p className="mt-1 text-xs text-[#849087]">Concluída em {new Date(row.earned_at).toLocaleDateString("pt-BR",{timeZone:"America/Recife"})}</p></div><div className="text-right"><p className="text-xl font-semibold text-[#174638]">{money(Number(row.amount_snapshot))}</p><span className={row.paid_at ? "text-xs font-semibold text-[#477763]" : "text-xs font-semibold text-[#9a6b2e]"}>{row.paid_at ? "Pago" : "Pendente"}</span></div></div>
          {row.paid_at ? <p className="mt-3 rounded-lg bg-[#edf2ec] px-3 py-2 text-xs text-[#547365]">Pagamento registrado em {new Date(row.paid_at).toLocaleDateString("pt-BR",{timeZone:"America/Recife"})}{row.payment_reference ? ` · Referência: ${row.payment_reference}` : ""}{row.payment_notes ? ` · ${row.payment_notes}` : ""}</p> : <form action={markCorrectorEarningPaid} className="mt-4 grid gap-2 sm:grid-cols-[1fr_1fr_auto]"><input type="hidden" name="earning_id" value={row.id}/><input name="payment_reference" maxLength={160} placeholder="Comprovante / ID da transferência (opcional)" className="rounded-lg border border-[#dce4dc] px-3 py-2.5 text-xs"/><input name="payment_notes" maxLength={500} placeholder="Observação (opcional)" className="rounded-lg border border-[#dce4dc] px-3 py-2.5 text-xs"/><button className="rounded-lg bg-[#174638] px-4 py-2.5 text-xs font-semibold text-white">Registrar como pago</button></form>}
        </article>})}</div> : <div className="rounded-2xl border border-dashed border-[#cbd8cd] bg-white p-8 text-center text-sm text-[#68756d]">As remunerações aparecerão aqui automaticamente quando uma correção for concluída.</div>}
      </section>
    </div>
  </main>;
}
