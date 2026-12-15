"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deletePlatformAccount } from "./actions";

export default function DeleteAccountButton({ userId, userName }: { userId: string; userName: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");

  function handleDelete() {
    const confirmed = window.confirm(
      `Tem certeza de que deseja excluir permanentemente a conta de "${userName}"? A pessoa perderá o acesso à plataforma. Os dados vinculados serão removidos conforme as regras de exclusão do banco. Essa ação não pode ser desfeita.`
    );
    if (!confirmed) return;
    setError("");
    startTransition(async () => {
      const result = await deletePlatformAccount(userId);
      if (result?.error) {
        setError(result.error);
        return;
      }
      router.refresh();
    });
  }

  return <div className="flex flex-col items-end gap-2">
    <button type="button" onClick={handleDelete} disabled={pending}
      className="rounded-xl border border-red-200 bg-white px-4 py-2.5 text-xs font-semibold text-red-700 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50">
      {pending ? "Excluindo..." : "Excluir conta"}
    </button>
    {error ? <p role="alert" className="max-w-xs text-right text-xs text-red-700">{error}</p> : null}
  </div>;
}
