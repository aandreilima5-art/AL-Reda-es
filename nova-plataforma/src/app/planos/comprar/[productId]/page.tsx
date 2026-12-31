import Link from "next/link";
import { notFound } from "next/navigation";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";
import { submitPixProof, startAsaasCardCheckout } from "./actions";

const money = (value: number) => Number(value).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
type PaymentOption = { id: string; product_id: string; code: string; title: string; price: number | string; original_price: number | string; is_on_sale: boolean; sale_price: number | string | null; monthly_mentorship_credits: number; installment_count: number | null; requires_contract: boolean; commitment_months: number };

export default async function PixPurchasePage({ params, searchParams }: { params: Promise<{ productId: string }>; searchParams: Promise<{ optionId?: string }> }) {
  const { productId } = await params;
  const { optionId } = await searchParams;
  const supabase = await createSupabaseServerClient();
  const user=await getRequestUser();
  const { data: product } = await supabase.from("billing_products")
    .select("id,title,description,price,original_price,is_on_sale,essay_credits,monitoring_credits,mentorship_credits,accompaniment_credits,individual_monitoring_credits,product_type,interval_unit,interval_count")
    .eq("id", productId).eq("is_active", true).single();
  if (!product) notFound();

  const { data: paymentOptionsData } = await supabase.from("billing_product_payment_options")
    .select("id,product_id,code,title,price,original_price,is_on_sale,sale_price,monthly_mentorship_credits,installment_count,requires_contract,commitment_months")
    .eq("product_id", product.id).eq("is_active", true).order("display_order").order("created_at");
  const availableOptions = paymentOptionsData ?? [];

  let option: PaymentOption | null = null;
  if (optionId) {
    const { data } = await supabase.from("billing_product_payment_options")
      .select("id,product_id,code,title,price,original_price,is_on_sale,sale_price,monthly_mentorship_credits,installment_count,requires_contract,commitment_months")
      .eq("id", optionId).eq("product_id", product.id).eq("is_active", true).maybeSingle();
    if (!data) notFound();
    option = data as PaymentOption;
  }
  const checkoutPath = `/planos/comprar/${product.id}${option ? "?optionId="+option.id : ""}`;
  const { data: pix } = option ? { data: null } : await supabase.from("billing_payment_settings")
    .select("pix_key,pix_key_type,pix_holder,pix_bank,payment_instructions").eq("id", true).maybeSingle();
  const optionPrice = option ? Number(option.is_on_sale ? option.sale_price : option.price) : Number(product.price);

  return <main className="min-h-screen bg-[#f5f6f1] px-5 py-12 text-[#20382d]"><div className="mx-auto max-w-2xl">
    <Link href="/planos/mentoria" className="text-sm font-semibold text-[#477763]">← Voltar às modalidades</Link>
    <section className="mt-7 rounded-3xl border border-[#e1e7df] bg-white p-7 sm:p-9">
      <div data-rsa-page-title="cluster"><p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#668173]">{option ? "Modalidade selecionada" : "Escolha como deseja pagar"}</p>
      <h1 className="mt-2 text-3xl font-semibold text-[#173f33]">{product.title}</h1>
      {product.description ? <p className="mt-2 text-sm text-[#68756d]">{product.description}</p> : null}</div>
      {option ? <div className="mt-5 rounded-2xl border border-[#e5d9f0] bg-[#fcf9ff] p-5">
        <p className="font-semibold text-[#50386A]">{option.title}</p>
        <p className="mt-1 text-sm text-[#756B83]">{option.code === "monthly_recurring" ? "Cobrança mensal recorrente, sem fidelidade." : option.code === "annual_recurring" ? "Cobrança mensal recorrente com compromisso de 12 meses." : option.code === "annual_installment" ? "Compra anual fechada, parcelada no cartão e sem renovação automática." : "Compra anual fechada, paga à vista e sem renovação automática."}</p>
        <p className="mt-2 text-xs text-[#756B83]">{option.monthly_mentorship_credits} crédito(s) de mentoria liberados por mês{option.commitment_months === 12 ? " · compromisso de 12 meses" : ""}{option.code === "annual_installment" ? " · até "+option.installment_count+" parcelas" : ""}</p>
        {option.is_on_sale ? <p className="mt-3 text-sm text-[#8A70B8] line-through">{option.code === "annual_installment" ? Math.max(1, Number(option.installment_count || 12))+"x de "+money(Number(option.original_price) / Math.max(1, Number(option.installment_count || 12))) : money(Number(option.original_price))+(option.code.includes("recurring") ? " / mês" : "")}</p> : null}
        {option.code === "annual_installment" ? <>
          <p className="mt-1 text-3xl font-extrabold text-[#8245A7]">{Math.max(1, Number(option.installment_count || 12))}x de {money(optionPrice / Math.max(1, Number(option.installment_count || 12)))}</p>
          <p className="mt-1 text-xs font-medium text-[#756B83]">Total {money(optionPrice)}</p>
        </> : <p className="text-3xl font-extrabold text-[#8245A7]">{money(optionPrice)}{option.code.includes("recurring") ? <span className="ml-1 text-sm font-semibold text-[#8A70B8]">/ mês</span> : null}</p>}
        {option.is_on_sale ? <p className="mt-1 text-sm font-semibold text-[#75439A]">Você economiza {money(option.code === "monthly_recurring" ? Number(option.original_price) - optionPrice : option.code === "annual_recurring" ? (Number(option.original_price) - optionPrice) * 12 : Number(option.original_price) - optionPrice)}{option.code === "monthly_recurring" ? " por mês" : option.code === "annual_recurring" ? " no ano" : " no total"}</p> : null}
      </div> : availableOptions.length ? null : <div className="mt-5"><p className="text-3xl font-extrabold text-[#174638]">{money(Number(product.price))}</p></div>}
      {!option && !availableOptions.length ? <div className="mt-3 space-y-2 text-sm text-[#53645a]">
        {product.essay_credits > 0 ? <p className="font-semibold text-[#174638]">{product.essay_credits} correções de redação</p> : null}
        {product.individual_monitoring_credits>0?<p>{product.individual_monitoring_credits} monitorias individuais de 30 minutos</p>:null}{product.monitoring_credits > 0 ? <p>{product.monitoring_credits} créditos de monitoria incluídos</p> : null}
        {product.mentorship_credits > 0 ? <p>{product.mentorship_credits} créditos de mentoria</p> : null}
        {product.accompaniment_credits > 0 ? <p>{product.accompaniment_credits} créditos de acompanhamento de simulados</p> : null}
      </div> : null}

      {!option && availableOptions.length ? <div className="mt-7 rounded-2xl border border-[#e5d9f0] bg-[#fcf9ff] p-5"><h2 className="font-semibold text-[#50386A]">Outras modalidades de pagamento</h2><p className="mt-1 text-sm text-[#756B83]">Escolha a forma de pagamento que melhor funciona para você.</p><div className="mt-4 space-y-3">{availableOptions.map((item: PaymentOption) => { const value = Number(item.is_on_sale && item.sale_price != null ? item.sale_price : item.price); const count = Math.max(1, Number(item.installment_count || 12)); const recurring = item.code === "monthly_recurring" || item.code === "annual_recurring"; return <div key={item.id} className="rounded-xl border border-[#e5d9f0] bg-white p-4"><p className="font-semibold text-[#50386A]">{item.title}</p><p className="mt-1 text-xs text-[#756B83]">{item.monthly_mentorship_credits} crédito(s) liberados por mês</p>{item.is_on_sale ? <p className="mt-2 text-xs text-[#8A70B8] line-through">{item.code === "annual_installment" ? count+"x de "+money(Number(item.original_price)/count) : money(Number(item.original_price))+(recurring ? " / mês" : "")}</p> : null}<p className="mt-1 text-xl font-extrabold text-[#8245A7]">{item.code === "annual_installment" ? count+"x de "+money(value/count) : money(value)+(recurring ? " / mês" : "")}</p><Link href={"/planos/comprar/"+product.id+"?optionId="+item.id} className="mt-3 inline-flex rounded-lg bg-[#8A70B8] px-4 py-2.5 text-sm font-semibold text-white">Escolher esta modalidade</Link></div>; })}</div></div> : null}
      {!user && (option || !availableOptions.length) ? <div className="mt-7 rounded-xl border border-[#dce4dc] p-5"><p className="text-sm text-[#53645a]">Para comprar, primeiro crie sua conta gratuita de aluno ou entre em uma conta existente.</p><div className="mt-4 flex flex-wrap gap-3"><Link href={`/cadastro?next=${encodeURIComponent(checkoutPath)}`} className="rounded-xl bg-[#174638] px-4 py-3 text-sm font-semibold text-white">Criar conta</Link><Link href={`/login?next=${encodeURIComponent(checkoutPath)}`} className="rounded-xl border border-[#cbd8cd] px-4 py-3 text-sm font-semibold text-[#174638]">Entrar</Link></div></div> : (option || !availableOptions.length) ? <div className="mt-7 rounded-2xl border border-[#dce4dc] p-5">
        <h2 className="font-semibold text-[#174638]">Pagamento seguro pelo Asaas</h2>
        <p className="mt-2 text-sm leading-6 text-[#68756d]">Você será direcionado ao ambiente seguro do Asaas. Os créditos serão liberados conforme a modalidade escolhida e após a confirmação da cobrança.</p>
        <form action={startAsaasCardCheckout} className="mt-4 space-y-4">
          <input type="hidden" name="product_id" value={product.id}/>
          {option ? <input type="hidden" name="payment_option_id" value={option.id}/> : <input type="hidden" name="payment_mode" value={product.interval_unit ? "recurring" : "detached"}/>}
          {option?.requires_contract ? <div className="rounded-xl bg-[#fbf7ff] p-4 text-sm text-[#554565]">
            <h3 className="font-semibold text-[#50386A]">Contrato anual de mentoria</h3>
            <p className="mt-2 leading-6">Ao assinar, você confirma o compromisso de 12 meses nesta modalidade. A cobrança e o parcelamento seguem a opção selecionada. Os créditos de mentoria serão liberados mensalmente, não todos de uma vez. As condições de cancelamento, inadimplência e reembolso observarão a legislação aplicável e os canais oficiais de atendimento.</p>
            <label className="mt-3 block text-xs font-semibold">Nome completo do contratante<input name="signer_full_name" required minLength={5} defaultValue="" autoComplete="name" className="mt-1 block w-full rounded-lg border border-[#e2d8eb] bg-white px-3 py-2.5 text-sm"/></label>
            <label className="mt-3 block text-xs font-semibold">CPF (opcional)<input name="signer_document" inputMode="numeric" maxLength={20} className="mt-1 block w-full rounded-lg border border-[#e2d8eb] bg-white px-3 py-2.5 text-sm" placeholder="000.000.000-00"/></label>
            <label className="mt-3 flex items-start gap-2 text-xs leading-5"><input type="checkbox" name="accept_contract" required className="mt-1 accent-[#8055a8]"/> Li e concordo com o contrato anual de mentoria e autorizo o registro da minha assinatura eletrônica.</label>
          </div> : option ? <div className="rounded-xl bg-[#f3f6f1] p-4 text-sm text-[#53645a]">
            <h3 className="font-semibold text-[#174638]">Termos da mentoria mensal</h3>
            <p className="mt-2 leading-6">A cobrança é mensal e sem fidelidade. A renovação ocorre a cada mês até o cancelamento. Você pode cancelar para interromper as próximas cobranças, sem compromisso mínimo. Os créditos do ciclo são liberados após a confirmação da respectiva cobrança.</p>
            <label className="mt-3 flex items-start gap-2 text-xs leading-5"><input type="checkbox" name="accept_terms" required className="mt-1 accent-[#174638]"/> Li e aceito os termos da modalidade mensal.</label>
          </div> : null}
          <label className="block text-sm font-medium text-[#53645a]">Cupom de desconto (opcional)
            <input name="coupon_code" type="text" maxLength={40} placeholder="Ex.: DESCONTO20" autoCapitalize="characters" className="mt-2 block w-full rounded-xl border border-[#dce4dc] px-3 py-3 text-sm uppercase"/>
          </label>
          <p className="text-xs leading-5 text-[#68756d]">O desconto será validado antes da cobrança. Cupons de bolsa integral ainda precisam ser ativados pela equipe para esta nova modalidade.</p>
          <button className="w-full rounded-xl bg-[#174638] px-5 py-3.5 text-sm font-semibold text-white">Aceitar e continuar para pagamento</button>
        </form>
      </div> : null}

      {!option && !availableOptions.length && user ? <>
        <div className="mt-7 rounded-2xl bg-[#f3f6f1] p-5">
          <h2 className="font-semibold text-[#174638]">Dados para transferência</h2>
          {pix?.pix_key ? <><p className="mt-3 text-sm text-[#53645a]">Chave PIX ({pix.pix_key_type || "tipo não informado"})</p><p className="mt-1 break-all text-lg font-semibold text-[#174638]">{pix.pix_key}</p>{pix.pix_holder ? <p className="mt-2 text-sm text-[#53645a]">Titular: {pix.pix_holder}</p> : null}{pix.pix_bank ? <p className="text-sm text-[#53645a]">Instituição: {pix.pix_bank}</p> : null}</> : <p className="mt-3 text-sm text-[#68756d]">Os dados do PIX ainda não foram configurados. Entre em contato com o administrador.</p>}
          {pix?.payment_instructions ? <p className="mt-3 whitespace-pre-line text-sm leading-6 text-[#53645a]">{pix.payment_instructions}</p> : null}
        </div>
        <form action={submitPixProof} encType="multipart/form-data" className="mt-7 space-y-4"><input type="hidden" name="product_id" value={product.id}/><h2 className="font-semibold text-[#174638]">Pagamento por PIX</h2><label className="block text-sm font-medium text-[#53645a]">Código do cupom (opcional)<input name="coupon_code" type="text" maxLength={40} placeholder="Ex.: BOLSA100" autoCapitalize="characters" className="mt-2 block w-full rounded-xl border border-[#dce4dc] px-3 py-3 text-sm uppercase"/></label><label className="block text-sm font-medium text-[#53645a]">Comprovante PIX (JPG, PNG, WEBP ou PDF; até 5 MB)<input name="receipt" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="mt-2 block w-full rounded-xl border border-[#dce4dc] p-3 text-sm"/></label><button className="w-full rounded-xl bg-[#174638] px-5 py-3.5 text-sm font-semibold text-white">Aplicar cupom e continuar</button></form>
      </> : null}
    </section>
  </div></main>;
}
