"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { promoteSelectedAccount } from "../administradores/actions";

type AccountOption = { id: string; full_name: string | null; role: string; created_at: string };

export default function PromoteAdminForm({ accounts }: { accounts: AccountOption[] }) {
  const [userId, setUserId] = useState("");
  const [message, setMessage] = useState("");
  const [isError, setIsError] = useState(false);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!userId) {
      setIsError(true);
      setMessage("Selecione uma conta.");
      return;
    }
    const selected = accounts.find(account => account.id === userId);
    const name = selected?.full_name?.trim() || "esta conta";
    if (!window.confirm(`Confirma que deseja conceder acesso administrativo completo a ${name}?`)) return;
    setMessage("");
    startTransition(async () => {
      const result = await promoteSelectedAccount(userId);
      if (result?.error) {
        setIsError(true);
        setMessage(result.error);
        return;
      }
      setIsError(false);
      setMessage("Permissão de administrador concedida com sucesso.");
      setUserId("");
      router.refresh();
    });
  }

  return <section className="mt-8 rounded-2xl border border-[#dce4dc] bg-white p-5 sm:p-6">
    <h2 className="text-lg font-semibold text-[#174638]">Adicionar administrador</h2>
    <p className="mt-2 text-sm leading-6 text-[#68756d]">Escolha uma conta já cadastrada, incluindo alunos e contas que ainda não compraram. Não é necessário digitar e-mail.</p>
    {accounts.length === 0 ? <p className="mt-4 text-sm text-[#68756d]">Todas as contas já são administradoras.</p> : <form onSubmit={submit} className="mt-4 flex flex-col gap-3 sm:flex-row">
      <select required value={userId} onChange={event => setUserId(event.target.value)} className="min-w-0 flex-1 rounded-xl border border-[#dce4dc] bg-white px-4 py-3 text-sm outline-none focus:border-[#477763]">
        <option value="">Selecione uma conta</option>
        {accounts.map(account => <option key={account.id} value={account.id}>{account.full_name?.trim() || "Conta sem nome"} · {account.role} · {new Date(account.created_at).toLocaleDateString("pt-BR", { timeZone: "America/Recife" })}</option>)}
      </select>
      <button type="submit" disabled={pending || !userId} className="rounded-xl bg-[#174638] px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">{pending ? "Atualizando..." : "Tornar administrador"}</button>
    </form>}
    {message ? <p role="status" className={`mt-3 text-sm ${isError ? "text-red-700" : "text-[#216B4D]"}`}>{message}</p> : null}
  </section>;
}
