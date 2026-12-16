"use client";

import { archiveBillingProduct } from "./actions";

export default function ArchiveProductButton({ productId, productTitle }: { productId: string; productTitle: string }) {
  return (
    <form action={archiveBillingProduct} onSubmit={(event) => {
      if (!window.confirm(`Arquivar o plano "${productTitle}"? Ele deixará de aparecer no catálogo, mas seu histórico será preservado.`)) event.preventDefault();
    }}>
      <input type="hidden" name="id" value={productId} />
      <button type="submit" className="rounded-xl border border-amber-200 px-4 py-2.5 text-sm font-semibold text-amber-800 hover:bg-amber-50">Arquivar plano</button>
    </form>
  );
}
