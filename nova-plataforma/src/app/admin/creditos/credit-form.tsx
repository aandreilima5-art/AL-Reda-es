"use client";

import { useActionState, useState } from "react";
import { Check, SlidersHorizontal } from "lucide-react";
import { adjustCreditWallet } from "./actions";
import { WALLETS, type WalletKey, type WalletSummary } from "./wallets";

const field = "mt-1.5 w-full rounded-lg border border-[var(--rsa-line)] bg-[var(--rsa-bg)] px-3 py-2.5 text-sm text-[var(--rsa-text)] focus:outline-2 focus:outline-[var(--rsa-accent)]";

export default function CreditForm({ studentId, summaries }: { studentId: string; summaries: WalletSummary[] }) {
  const [wallet, setWallet] = useState<WalletKey>("essay");
  const [state, action, pending] = useActionState(adjustCreditWallet, {});
  const summary = summaries.find(item => item.key === wallet);
  const limiting = wallet === "monitoringLimit";
  const unavailable = !summary || summary.balance === null;
  const selectedLabel = WALLETS.find(item => item.key === wallet)?.label;
  return (
    <section className="rounded-xl border border-[var(--rsa-line)] bg-[var(--rsa-surface)] p-4 sm:p-5">
      <div className="flex items-center gap-2"><SlidersHorizontal size={17} aria-hidden="true"/><h3 className="font-semibold">Ajustar créditos</h3></div>
      <form action={action} className="mt-4 space-y-3">
        <input type="hidden" name="student_id" value={studentId}/>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-medium">Carteira
            <select className={field} name="wallet" value={wallet} disabled={pending} onChange={event => setWallet(event.target.value as WalletKey)}>
              {WALLETS.map(item => <option value={item.key} key={item.key}>{item.label}</option>)}
            </select>
          </label>
          <label className="text-xs font-medium">{limiting ? "Novo limite máximo" : "Quantidade (+ concede / − retira)"}
            <input key={wallet + ":" + (limiting ? String(summary?.balance) + ":" + summary?.bookings : "")} name="amount" type="number" min={limiting ? 0 : -500} max={500} step={1} required disabled={pending || unavailable} defaultValue={limiting && summary?.balance != null ? summary.balance + summary.bookings : undefined} placeholder={limiting ? "Ex.: 4" : "Ex.: 2 ou -1"} className={field}/>
          </label>
        </div>
        {wallet === "monitoring" && <div className="rounded-lg border border-[var(--rsa-line)] bg-[var(--rsa-accent-soft)] p-3 text-xs">Este ajuste modifica os créditos de monitoria de redação. Para liberar mais agendamentos, confira também o limite de agendamentos do aluno.</div>}
        <label className="block text-xs font-medium">Motivo do ajuste
          <input name="reason" required minLength={4} maxLength={240} disabled={pending || unavailable} placeholder="Ex.: crédito de cortesia" className={field}/>
        </label>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-[var(--rsa-muted)]">{unavailable ? "Saldo indisponível. Recarregue a página antes de ajustar." : limiting ? "O ajuste de limite não altera a carteira de monitoria." : `Saldo atual: ${summary.balance} · ${selectedLabel}`}</span>
          <button disabled={pending || unavailable} className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#174638] px-4 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"><Check size={16} aria-hidden="true"/>{pending ? "Registrando…" : "Registrar ajuste"}</button>
        </div>
        {state.error && <div role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm">{state.error}</div>}
        {state.success && !state.error && <div role="status" className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-sm">{state.success}</div>}
      </form>
    </section>
  );
}
