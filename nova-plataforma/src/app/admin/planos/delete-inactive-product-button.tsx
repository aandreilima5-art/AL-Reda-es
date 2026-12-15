"use client";

import { deleteBillingProduct } from "./actions";

export default function DeleteInactiveProductButton({ productId, productTitle }: { productId: string; productTitle: string }) {
  return (
    <form action={deleteBillingProduct} onSubmit={(event) => {
      if (!window.confirm(`Tem certeza de que deseja excluir o plano inativo "${productTitle}"? Essa ação não poderá ser desfeita.`)) event.preventDefault();
    }}>
      <input type="hidden" name="id" value={productId} />
      <button type="submit" className="rounded-xl border border-red-200 px-4 py-2.5 text-sm font-semibold text-red-700 hover:bg-red-50">Excluir plano</button>
    </form>
  );
}
