"use client";

import { useState } from "react";
import Link from "next/link";
import { signOut } from "@/app/actions";

export default function AccountMenu({ label, fullName, email, compact = false }: {
  label: string; fullName: string; email: string; compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`relative ${open ? "z-[9999]" : "z-0"}`}>
      <button type="button" onClick={() => setOpen(value => !value)} aria-expanded={open}
        className={compact ? "max-w-28 truncate rounded-full border border-white/20 px-3 py-2 text-xs font-semibold rsa-brand hover:bg-white/10" : "max-w-40 truncate rounded-full px-3 py-2 font-semibold rsa-brand transition hover:bg-white/10"}
        title={fullName || email || "Minha conta"}>
        {label} <span aria-hidden="true" className="ml-1 text-xs">⌄</span>
      </button>
      {open ? (
        <>
          <button type="button" aria-label="Fechar menu" className="fixed inset-0 z-[9998] cursor-default" onClick={() => setOpen(false)} />
          <div className="absolute right-0 z-[9999] mt-2 w-60 overflow-hidden rounded-2xl border border-[var(--rsa-line)] bg-[var(--rsa-surface)] p-2 text-[var(--rsa-text)] shadow-xl">
            <div className="border-b border-slate-100 px-3 py-2">
              <p className="truncate text-sm font-semibold">{fullName || label}</p>
              <p className="truncate text-xs text-slate-500">{email}</p>
            </div>
            <Link href="/conta" onClick={() => setOpen(false)} className="mt-1 block rounded-xl px-3 py-2.5 text-sm font-medium hover:bg-slate-50">
              Editar meus dados
            </Link>
            <form action={signOut}><button type="submit" className="rsa-account-link w-full rounded-xl px-3 py-2.5 text-left text-sm">Trocar conta</button></form>
            <form action={signOut}>
              <button type="submit" className="w-full rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-red-600 hover:bg-red-50">
                Sair da conta
              </button>
            </form>
          </div>
        </>
      ) : null}
    </div>
  );
}
