import { getRequestRoleProfile } from "@/lib/workspace-context";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";

const money = (value: number) => Number(value || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const date = (value: string) => new Date(value).toLocaleString("pt-BR", { timeZone: "America/Recife" });
const statusLabel: Record<string, string> = {
  pending: "Pendente", paid: "Pago", failed: "Falhou", cancelled: "Cancelado",
  refunded: "Estornado", partially_refunded: "Estorno parcial", awaiting_payment: "Aguardando pagamento"
};

export default async function AdminComprasPage() {
  const supabase = await createSupabaseServerClient();
  const user=await getRequestUser();
  if (!user) redirect("/login");
  const me=await getRequestRoleProfile(user.id);
  if (me?.role !== "admin") redirect("/");

  const { data: payments, error } = await supabase.from("billing_payments")
    .select("id,student_id,product_id,subscription_id,provider,provider_payment_id,asaas_checkout_id,status,amount,currency,product_title_snapshot,product_type_snapshot,essay_credits_snapshot,monitoring_credits_snapshot,mentorship_credits_snapshot,accompaniment_credits_snapshot,payment_mode,created_at,paid_at,updated_at")
    .order("created_at", { ascending: false }).limit(300);

  const rows = payments || [];
  // Compras pagas ficam visíveis; os demais status permanecem recolhidos.
  const completedRows = rows.filter(p => p.status === "paid");
  const otherRows = rows.filter(p => p.status !== "paid");
  const ids = [...new Set(rows.map(p => p.student_id).filter(Boolean))];
  const [{ data: profiles }, { data: events, error: eventsError }] = await Promise.all([
    ids.length ? supabase.from("profiles").select("id,full_name").in("id", ids) : Promise.resolve({ data: [] as any[] }),
    supabase.from("billing_payment_events").select("payment_id,event_type,processing_error,processed_at,created_at").order("created_at", { ascending: false }).limit(500)
  ]);
  const names = new Map((profiles || []).map(p => [p.id, p.full_name || "Conta sem nome"]));
  const latestEvent = new Map<string, any>();
  for (const event of events || []) if (event.payment_id && !latestEvent.has(event.payment_id)) latestEvent.set(event.payment_id, event);

  const paidCount = rows.filter(p => p.status === "paid").length;
  const pendingCount = rows.filter(p => p.status === "pending").length;
  const paidTotal = rows.filter(p => p.status === "paid").reduce((sum, p) => sum + Number(p.amount || 0), 0);

  return <main className="min-h-screen bg-[#f5f6f1] text-[#20382d]">
    <header className="border-b border-[#e1e7df] bg-white"><div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-5">
      <Link href="/admin" className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#174638] text-sm font-semibold text-[#f3f1e9]">AM</span><span className="text-sm font-semibold text-[#174638]">Painel administrativo</span></Link>
      <Link href="/admin" className="text-sm font-medium text-[#547365]">Voltar ao painel</Link>
    </div></header>
    <div className="mx-auto max-w-7xl px-6 py-10">
      <div data-rsa-page-title="cluster"><p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#668173]">Gestão financeira</p>
      <h1 className="mt-2 text-3xl font-semibold text-[#173f33]">Compras da plataforma</h1>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-[#68756d]">Acompanhe pedidos feitos por cartão, PIX e demais meios, com status do pagamento e retorno dos eventos do Asaas. Esta tela não altera pagamentos nem concede créditos.</p></div>

      <section className="mt-8 grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-[#e1e7df] bg-white p-5"><p className="text-xs text-[#758278]">Compras registradas</p><p className="mt-2 text-2xl font-semibold text-[#174638]">{rows.length}</p></div>
        <div className="rounded-2xl border border-[#e1e7df] bg-white p-5"><p className="text-xs text-[#758278]">Pagamentos confirmados</p><p className="mt-2 text-2xl font-semibold text-[#174638]">{paidCount}</p><p className="mt-1 text-xs text-[#758278]">Total confirmado: {money(paidTotal)}</p></div>
        <div className="rounded-2xl border border-[#e1e7df] bg-white p-5"><p className="text-xs text-[#758278]">Aguardando confirmação</p><p className="mt-2 text-2xl font-semibold text-[#174638]">{pendingCount}</p></div>
      </section>

      {error ? <p className="mt-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">Não foi possível consultar as compras: {error.message}</p> : null}
      {eventsError ? <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">Os pedidos foram carregados, mas não foi possível consultar os detalhes dos eventos de pagamento.</p> : null}

      <section className="mt-8">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold text-[#174638]">Compras pagas e concluídas</h2><span className="text-xs text-[#849087]">{completedRows.length} compras confirmadas</span></div>
        <div className="space-y-3">
          {completedRows.map(p => {
            const event = latestEvent.get(p.id);
            const expectedCredits = Number(p.essay_credits_snapshot || 0) + Number(p.monitoring_credits_snapshot || 0) + Number(p.mentorship_credits_snapshot || 0) + Number(p.accompaniment_credits_snapshot || 0);
            return <article key={p.id} className="rounded-2xl border border-[#e1e7df] bg-white p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="font-semibold text-[#174638]">{p.product_title_snapshot || "Produto"}</h3>
                  <p className="mt-1 text-sm text-[#68756d]">{names.get(p.student_id) || "Conta não identificada"} · {date(p.created_at)}</p>
                  <p className="mt-2 text-sm font-semibold text-[#174638]">{money(Number(p.amount))} <span className="font-normal text-[#849087]">· {(p.provider || "não informado").toUpperCase()} · {p.payment_mode || "modalidade não informada"}</span></p>
                </div>
                <span className={p.status === "paid" ? "rounded-full bg-green-50 px-3 py-1.5 text-xs font-semibold text-green-800" : p.status === "pending" ? "rounded-full bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800" : "rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700"}>{statusLabel[p.status] || p.status}</span>
              </div>
              <div className="mt-4 grid gap-2 border-t border-[#e8ece6] pt-4 text-xs text-[#68756d] sm:grid-cols-2 lg:grid-cols-4">
                <p>Créditos previstos: <strong className="text-[#174638]">{expectedCredits}</strong></p>
                <p>Correção: <strong className="text-[#174638]">{p.essay_credits_snapshot || 0}</strong></p>
                <p>Monitoria: <strong className="text-[#174638]">{p.monitoring_credits_snapshot || 0}</strong></p>
                <p>Mentoria: <strong className="text-[#174638]">{p.mentorship_credits_snapshot || 0}</strong></p>
                <p>Acompanhamento: <strong className="text-[#174638]">{p.accompaniment_credits_snapshot || 0}</strong></p>
                <p>Pago em: <strong className="text-[#174638]">{p.paid_at ? date(p.paid_at) : "—"}</strong></p>
                <p className="break-all">ID do pedido: <strong className="font-mono text-[#174638]">{p.id}</strong></p>
                <p className="break-all">ID Asaas: <strong className="font-mono text-[#174638]">{p.provider_payment_id || p.asaas_checkout_id || "—"}</strong></p>
              </div>
              {event ? <div className="mt-3 rounded-xl bg-[#f7f9f6] p-3 text-xs text-[#68756d]"><p>Último evento: <strong className="text-[#174638]">{event.event_type}</strong> · {event.processed_at ? "Processado" : "Ainda não processado"}</p>{event.processing_error ? <p className="mt-1 break-words text-red-700">Falha no processamento: {event.processing_error}</p> : null}</div> : null}
              {p.status === "paid" && expectedCredits > 0 ? <p className="mt-3 text-xs text-[#68756d]">Para conferir o saldo e o extrato do comprador, acesse <Link className="font-semibold text-[#477763] underline" href="/admin/creditos">Gestão de créditos</Link>. O número acima é o previsto no produto, não uma confirmação do crédito no extrato.</p> : null}
            </article>;
          })}
        </div>
        {!completedRows.length && !error ? <p className="rounded-2xl border border-dashed border-[#cbd8cd] bg-white p-8 text-center text-sm text-[#68756d]">Nenhuma compra paga e concluída até o momento.</p> : null}
        {otherRows.length > 0 ? <details className="mt-6 overflow-hidden rounded-2xl border border-[#e1e7df] bg-white">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 text-sm font-semibold text-[#52665a]">
            <span>Compras não concluídas · {otherRows.length}</span>
            <span className="text-xs font-medium text-[#849087]">Pendentes, falharam, canceladas ou estornadas</span>
          </summary>
          <div className="space-y-3 border-t border-[#e8ece6] bg-[#fafbf9] p-4">
          {otherRows.map(p => {
            const event = latestEvent.get(p.id);
            const expectedCredits = Number(p.essay_credits_snapshot || 0) + Number(p.monitoring_credits_snapshot || 0) + Number(p.mentorship_credits_snapshot || 0) + Number(p.accompaniment_credits_snapshot || 0);
            return <article key={p.id} className="rounded-2xl border border-[#e1e7df] bg-white p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="font-semibold text-[#174638]">{p.product_title_snapshot || "Produto"}</h3>
                  <p className="mt-1 text-sm text-[#68756d]">{names.get(p.student_id) || "Conta não identificada"} · {date(p.created_at)}</p>
                  <p className="mt-2 text-sm font-semibold text-[#174638]">{money(Number(p.amount))} <span className="font-normal text-[#849087]">· {(p.provider || "não informado").toUpperCase()} · {p.payment_mode || "modalidade não informada"}</span></p>
                </div>
                <span className={p.status === "paid" ? "rounded-full bg-green-50 px-3 py-1.5 text-xs font-semibold text-green-800" : p.status === "pending" ? "rounded-full bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800" : "rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700"}>{statusLabel[p.status] || p.status}</span>
              </div>
              <div className="mt-4 grid gap-2 border-t border-[#e8ece6] pt-4 text-xs text-[#68756d] sm:grid-cols-2 lg:grid-cols-4">
                <p>Créditos previstos: <strong className="text-[#174638]">{expectedCredits}</strong></p>
                <p>Correção: <strong className="text-[#174638]">{p.essay_credits_snapshot || 0}</strong></p>
                <p>Monitoria: <strong className="text-[#174638]">{p.monitoring_credits_snapshot || 0}</strong></p>
                <p>Mentoria: <strong className="text-[#174638]">{p.mentorship_credits_snapshot || 0}</strong></p>
                <p>Acompanhamento: <strong className="text-[#174638]">{p.accompaniment_credits_snapshot || 0}</strong></p>
                <p>Pago em: <strong className="text-[#174638]">{p.paid_at ? date(p.paid_at) : "—"}</strong></p>
                <p className="break-all">ID do pedido: <strong className="font-mono text-[#174638]">{p.id}</strong></p>
                <p className="break-all">ID Asaas: <strong className="font-mono text-[#174638]">{p.provider_payment_id || p.asaas_checkout_id || "—"}</strong></p>
              </div>
              {event ? <div className="mt-3 rounded-xl bg-[#f7f9f6] p-3 text-xs text-[#68756d]"><p>Último evento: <strong className="text-[#174638]">{event.event_type}</strong> · {event.processed_at ? "Processado" : "Ainda não processado"}</p>{event.processing_error ? <p className="mt-1 break-words text-red-700">Falha no processamento: {event.processing_error}</p> : null}</div> : null}
              {p.status === "paid" && expectedCredits > 0 ? <p className="mt-3 text-xs text-[#68756d]">Para conferir o saldo e o extrato do comprador, acesse <Link className="font-semibold text-[#477763] underline" href="/admin/creditos">Gestão de créditos</Link>. O número acima é o previsto no produto, não uma confirmação do crédito no extrato.</p> : null}
            </article>;
          })}
        </div>
        </details> : null}
      </section>
    </div>
  </main>;
}
