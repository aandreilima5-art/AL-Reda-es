"use client";

export default function PrintContractButton() {
  return <button type="button" onClick={() => window.print()} className="rounded-lg border border-[#d9d1e7] px-3 py-2 text-xs font-semibold text-[#7058a8] print:hidden">Imprimir / salvar PDF</button>;
}
