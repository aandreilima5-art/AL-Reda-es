"use client";

import { useState } from "react";
import { saveMentorshipPaymentOptions } from "./payment-options-actions";

type Option = {
  id?: string;
  code: "monthly_recurring" | "annual_recurring" | "annual_installment" | "annual_upfront";
  title: string;
  original_price: string;
  monthly_mentorship_credits: string;
  installment_count: string;
  is_on_sale: boolean;
  sale_price: string;
  is_active: boolean;
};

const choices = [
  { value: "monthly_recurring", label: "Mensal recorrente · sem fidelidade" },
  { value: "annual_recurring", label: "Anual recorrente · 12 meses" },
  { value: "annual_installment", label: "Anual parcelado · compra fechada" },
  { value: "annual_upfront", label: "Anual à vista · compra fechada" },
] as const;

const blank = (code: Option["code"] = "monthly_recurring"): Option => ({
  code, title: choices.find((item) => item.value === code)?.label.split(" · ")[0] || "",
  original_price: "", monthly_mentorship_credits: "1", installment_count: "12",
  is_on_sale: false, sale_price: "", is_active: true,
});

export default function MentorshipPaymentOptionsEditor({
  productId, credits, initialOptions, featuredPaymentOptionCode,
}: {
  productId: string;
  credits: number;
  featuredPaymentOptionCode?: string | null;
  initialOptions: Array<{
    id: string; code: Option["code"]; title: string; price: number;
    original_price: number | null; sale_price: number | null;
    monthly_mentorship_credits: number; installment_count: number | null;
    is_on_sale: boolean; is_active: boolean;
  }>;
}) {
  const [rows, setRows] = useState<Option[]>(initialOptions.map((item) => ({
    id: item.id, code: item.code, title: item.title,
    original_price: String(item.original_price ?? item.price),
    monthly_mentorship_credits: String(item.monthly_mentorship_credits),
    installment_count: String(item.installment_count ?? 12),
    is_on_sale: item.is_on_sale, sale_price: item.sale_price == null ? "" : String(item.sale_price),
    is_active: item.is_active,
  })));
  const [featuredCode, setFeaturedCode] = useState(featuredPaymentOptionCode || "");
  const [newCode, setNewCode] = useState<Option["code"]>("monthly_recurring");
  const usedCodes = new Set(rows.map((row) => row.code));
  const available = choices.filter((item) => !usedCodes.has(item.value));
  // Keep the controlled select synchronized when its previously selected option
  // becomes unavailable after adding/removing a modality.
  const selectedNewCode = available.some((item) => item.value === newCode)
    ? newCode
    : (available[0]?.value ?? "monthly_recurring");

  function patch(index: number, changes: Partial<Option>) {
    setRows((current) => current.map((row, i) => i === index ? { ...row, ...changes } : row));
  }

  return (
    <form action={saveMentorshipPaymentOptions} className="mt-4 border-t border-[#eee7f4] pt-4">
      <input type="hidden" name="product_id" value={productId} />
      <input type="hidden" name="options_json" value={JSON.stringify(rows)} />
      <input type="hidden" name="featured_payment_option_code" value={featuredCode} />
      <div className="mb-4 rounded-xl border border-[#cbb5df] bg-white p-4">
        <label className="block text-xs font-semibold text-[#675574]">Modalidade que ficará em evidência no catálogo público</label>
        <select value={featuredCode} onChange={(e) => setFeaturedCode(e.target.value)} className="mt-2 w-full rounded-lg border border-[#e2d8eb] bg-white px-3 py-2.5 text-sm">
          <option value="">Usar a modalidade mensal padrão</option>
          {rows.filter(row => row.is_active).map(row => <option key={row.code} value={row.code}>{choices.find(item => item.value === row.code)?.label || row.title}</option>)}
        </select>
        <p className="mt-1 text-[11px] text-[#81748d]">As demais modalidades continuarão disponíveis no botão “Ver outras modalidades de pagamento”.</p>
      </div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div><h4 className="text-sm font-semibold text-[#4e3568]">Todas as modalidades deste plano</h4><p className="mt-1 text-xs text-[#81748d]">Edite os valores abaixo e salve tudo de uma só vez.</p></div>
        <span className="rounded-full bg-[#f1e8fa] px-3 py-1 text-xs font-semibold text-[#754c9c]">{rows.length} configurada(s)</span>
      </div>
      <div className="space-y-3">
        {rows.map((row, index) => (
          <section key={row.code} className="rounded-xl border border-[#e8dff0] bg-[#fdfbff] p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-[#4e3568]">{choices.find((item) => item.value === row.code)?.label}</p>
              <div className="flex items-center gap-3"><label className="flex items-center gap-2 text-xs font-medium text-[#675574]"><input type="checkbox" checked={row.is_active} onChange={(e) => patch(index, { is_active: e.target.checked })} className="accent-[#8055a8]" /> Disponível para compra</label><button type="button" aria-label={`Remover ${row.title}`} title="Remover modalidade da lista" onClick={() => { if (!row.id || window.confirm(`Excluir a modalidade “${row.title}” deste plano?`)) setRows((current) => current.filter((_, i) => i !== index)); if (featuredCode === row.code) setFeaturedCode(""); }} className="flex h-8 w-8 items-center justify-center rounded-full border border-red-200 text-xl font-medium leading-none text-red-600 hover:bg-red-50" >×</button></div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <label className="text-xs font-semibold text-[#675574]">Nome exibido ao aluno<input value={row.title} onChange={(e) => patch(index, { title: e.target.value })} maxLength={100} required className="mt-1 w-full rounded-lg border border-[#e2d8eb] bg-white px-3 py-2.5 text-sm font-normal" /></label>
              <label className="text-xs font-semibold text-[#675574]">Preço normal (R$)<input value={row.original_price} onChange={(e) => patch(index, { original_price: e.target.value })} type="number" min="0.01" max="99999" step="0.01" required className="mt-1 w-full rounded-lg border border-[#e2d8eb] bg-white px-3 py-2.5 text-sm font-normal" placeholder="Ex.: 299,90" /></label>
              <label className="text-xs font-semibold text-[#675574]">Créditos liberados por mês<input value={row.monthly_mentorship_credits} onChange={(e) => patch(index, { monthly_mentorship_credits: e.target.value })} type="number" min="1" max="100" step="1" required className="mt-1 w-full rounded-lg border border-[#e2d8eb] bg-white px-3 py-2.5 text-sm font-normal" /></label>
              {row.code === "annual_installment" ? <label className="text-xs font-semibold text-[#675574]">Quantidade de parcelas<select value={row.installment_count} onChange={(e) => patch(index, { installment_count: e.target.value })} className="mt-1 w-full rounded-lg border border-[#e2d8eb] bg-white px-3 py-2.5 text-sm font-normal">{Array.from({ length: 11 }, (_, i) => i + 2).map((n) => <option key={n} value={n}>{n}x</option>)}</select></label> : null}
              <div className="rounded-lg border border-[#eee7f4] bg-white p-3 sm:col-span-2 lg:col-span-2">
                <label className="flex items-center gap-2 text-xs font-semibold text-[#754c9c]"><input type="checkbox" checked={row.is_on_sale} onChange={(e) => patch(index, { is_on_sale: e.target.checked })} className="accent-[#8055a8]" /> Aplicar desconto manual</label>
                {row.is_on_sale ? <label className="mt-2 block text-xs font-semibold text-[#675574]">Preço com desconto (R$)<input value={row.sale_price} onChange={(e) => patch(index, { sale_price: e.target.value })} type="number" min="0.01" max="99999" step="0.01" required className="mt-1 w-full rounded-lg border border-[#e2d8eb] px-3 py-2.5 text-sm font-normal" placeholder="Ex.: 249,90" /></label> : null}
              </div>
            </div>
          </section>
        ))}
        {!rows.length ? <p className="rounded-lg border border-dashed border-[#e2d8eb] p-4 text-sm text-[#81748d]">Todas as modalidades foram removidas. Salve para confirmar a exclusão no plano.</p> : null}
      </div>
      {available.length ? <div className="mt-4 flex flex-wrap items-center gap-2">
        <select value={selectedNewCode} onChange={(e) => setNewCode(e.target.value as Option["code"])} className="min-w-0 flex-1 rounded-lg border border-[#e2d8eb] bg-white px-3 py-2.5 text-sm">{available.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select>
        <button type="button" onClick={() => {
          const codeToAdd = selectedNewCode;
          if (rows.some((row) => row.code === codeToAdd)) return;
          setRows((current) => [...current, { ...blank(codeToAdd), monthly_mentorship_credits: String(Math.max(1, credits)) }]);
          const nextAvailable = choices.find((item) => item.value !== codeToAdd && !rows.some((row) => row.code === item.value));
          if (nextAvailable) setNewCode(nextAvailable.value);
        }} className="rounded-lg border border-[#cbb5df] px-4 py-2.5 text-sm font-semibold text-[#754c9c] hover:bg-[#f7f1fc]">+ Adicionar modalidade</button>
      </div> : <p className="mt-3 text-xs text-[#81748d]">As quatro modalidades já foram adicionadas. Você pode editar ou desativar qualquer uma.</p>}
      <div className="mt-4 flex justify-end"><button type="submit" className="rounded-xl bg-[#754c9c] px-5 py-3 text-sm font-semibold text-white">{rows.length ? "Salvar todas as modalidades" : "Confirmar exclusão das modalidades"}</button></div>
    </form>
  );
}
