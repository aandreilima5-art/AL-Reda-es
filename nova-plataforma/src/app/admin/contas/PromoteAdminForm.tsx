"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { promoteAccountToAdmin } from "./actions";

export default function PromoteAdminForm() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [isError, setIsError] = useState(false);
  const [pending, startTransition] = useTransition();

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!window.confirm("Confirma que deseja conceder acesso administrativo completo a esta conta?")) return;
    setMessage("");
    startTransition(async () => {
      const result = await promoteAccountToAdmin(email);
      if (result?.error) {
        setIsError(true);
        setMessage(result.error);
        return;
      }
      setIsError(false);
      setMessage("Permissão de administrador concedida com sucesso.");
      setEmail("");
    });
  }

  return <section className="mt-8 rounded-2xl border border-[#dce4dc] bg-white p-5 sm:p-6">
    <h2 className="text-lg font-semibold text-[#174638]">Adicionar administrador</h2>
    <p className="mt-2 text-sm leading-6 text-[#68756d]">Informe o e-mail que a pessoa já utiliza para entrar na plataforma. Ela receberá acesso ao painel administrativo na próxima atualização da sessão.</p>
    <form onSubmit={submit} className="mt-4 flex flex-col gap-3 sm:flex-row">
      <input type="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="email@exemplo.com" className="min-w-0 flex-1 rounded-xl border border-[#dce4dc] px-4 py-3 text-sm outline-none focus:border-[#477763]" />
      <button type="submit" disabled={pending} className="rounded-xl bg-[#174638] px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">{pending ? "Atualizando..." : "Tornar administrador"}</button>
    </form>
    {message ? <p role="status" className={`mt-3 text-sm ${isError ? "text-red-700" : "text-[#216B4D]"}`}>{message}</p> : null}
  </section>;
}
