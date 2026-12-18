import Link from "next/link";
import { notFound } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { submitPixProof, startAsaasCardCheckout } from "./actions";

const money = (value: number) => Number(value).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export default async function PixPurchasePage({ params }: { params: Promise<{ productId: string }> }) {
  const { productId } = await params;
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: product } = await supabase.from("billing_products")
    .select("id,title,description,price,original_price,is_on_sale,essay_credits,monitoring_credits,mentorship_credits,accompaniment_credits,product_type,interval_unit,interval_count")
    .eq("id", productId).eq("is_active", true).single();
  if (!product) notFound();
  const checkoutPath = `/planos/comprar/${product.id}`;
  const { data: pix } = await supabase.from("billing_payment_settings")
    .select("pix_key,pix_key_type,pix_holder,pix_bank,payment_instructions").eq("id", true).maybeSingle();

  return <main className="min-h-screen bg-[#f5f6f1] px-5 py-12 text-[#20382d]"><div className="mx-auto max-w-2xl">
    <Link href="/planos" className="text-sm font-semibold text-[#477763]">← Voltar aos planos</Link>
    <section className="mt-7 rounded-3xl border border-[#e1e7df] bg-white p-7 sm:p-9">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#668173]">Escolha como deseja pagar</p>
      <h1 className="mt-2 text-3xl font-semibold text-[#173f33]">{product.title}</h1>
      <p className="mt-2 text-sm text-[#68756d]">{product.description || "Créditos independentes para correção, monitoria de redação, acompanhamento de simulados e mentoria."}</p>
      <div className="mt-5">{product.is_on_sale ? <><p className="text-sm font-medium text-[#8A70B8] line-through">{money(Number(product.original_price ?? product.price))}</p><span className="mt-1 inline-flex rounded-full bg-gradient-to-r from-[#8A55B5] to-[#B56BCB] px-3 py-1 text-xs font-extrabold tracking-wide text-white">CONDIÇÃO ESPECIAL · {Math.round((1 - Number(product.price) / Number(product.original_price ?? product.price)) * 100)}% OFF</span></> : null}<p className={`mt-1 text-3xl font-extrabold ${product.is_on_sale ? "text-[#8245A7]" : "text-[#174638]"}`}>{money(Number(product.price))}</p></div>
      <div className="mt-3 space-y-2 text-sm text-[#53645a]">
        {product.essay_credits > 0 ? <p className="text-base font-semibold text-[#174638]">{product.essay_credits} {product.essay_credits === 1 ? "correção de redação" : "correções de redação"}</p> : null}
        {product.monitoring_credits > 0 ? <p><span className="inline-flex items-center gap-2 rounded-full border border-[#BFE5D5] bg-[#EFFAF4] px-3 py-1.5 text-xs font-semibold text-[#216B4D]"><span className="rounded-full bg-[#D5F1E2] px-2 py-0.5">{product.monitoring_credits} {product.monitoring_credits === 1 ? "crédito" : "créditos"}</span> de monitoria incluídos</span></p> : null}
        {product.mentorship_credits > 0 ? <p>{product.mentorship_credits} créditos de mentoria</p> : null}
        {product.accompaniment_credits > 0 ? <p>{product.accompaniment_credits} créditos de acompanhamento de simulados</p> : null}
      </div>
      <div className="mt-7 rounded-2xl bg-[#f3f6f1] p-5">
        <h2 className="font-semibold text-[#174638]">Dados para transferência</h2>
        {pix?.pix_key ? <><p className="mt-3 text-sm text-[#53645a]">Chave PIX ({pix.pix_key_type || "tipo não informado"})</p><p className="mt-1 break-all text-lg font-semibold text-[#174638]">{pix.pix_key}</p>{pix.pix_holder ? <p className="mt-2 text-sm text-[#53645a]">Titular: {pix.pix_holder}</p> : null}{pix.pix_bank ? <p className="text-sm text-[#53645a]">Instituição: {pix.pix_bank}</p> : null}</> : <p className="mt-3 text-sm text-[#68756d]">Os dados do PIX ainda não foram configurados. Entre em contato com o administrador.</p>}
        {pix?.payment_instructions ? <p className="mt-3 whitespace-pre-line text-sm leading-6 text-[#53645a]">{pix.payment_instructions}</p> : null}
      </div>
      {!user ? <div className="mt-7 rounded-xl border border-[#dce4dc] p-5"><p className="text-sm text-[#53645a]">Para comprar, primeiro crie sua conta gratuita de aluno ou entre em uma conta existente.</p><div className="mt-4 flex flex-wrap gap-3"><Link href={`/cadastro?next=${encodeURIComponent(checkoutPath)}`} className="rounded-xl bg-[#174638] px-4 py-3 text-sm font-semibold text-white">Criar conta</Link><Link href={`/login?next=${encodeURIComponent(checkoutPath)}`} className="rounded-xl border border-[#cbd8cd] px-4 py-3 text-sm font-semibold text-[#174638]">Entrar</Link></div></div> :
      <><div className="mt-7 rounded-2xl border border-[#dce4dc] p-5">
        <h2 className="font-semibold text-[#174638]">Cartão de crédito pelo Asaas</h2>
        <p className="mt-2 text-sm leading-6 text-[#68756d]">Você será direcionado ao ambiente seguro do Asaas para preencher os dados do cartão. O acesso e os créditos serão liberados somente após a confirmação automática do pagamento.</p>
        <form action={startAsaasCardCheckout} className="mt-4 space-y-3">
          <input type="hidden" name="product_id" value={product.id}/>
          {product.interval_unit === "year" ? <label className="block text-sm font-medium text-[#53645a]">Forma de cobrança
            <select name="payment_mode" defaultValue="recurring" className="mt-2 block w-full rounded-xl border border-[#dce4dc] bg-white px-3 py-3 text-sm">
              <option value="recurring">Assinatura anual com renovação automática</option>
              <option value="installment">Pagamento anual em até 10 parcelas, sem renovação automática</option>
            </select>
          </label> : <input type="hidden" name="payment_mode" value={product.interval_unit ? "recurring" : "detached"}/>}
          <label className="block text-sm font-medium text-[#53645a]">Cupom de desconto (opcional)
            <input name="coupon_code" type="text" maxLength={40} placeholder="Ex.: DESCONTO20" autoCapitalize="characters" className="mt-2 block w-full rounded-xl border border-[#dce4dc] px-3 py-3 text-sm uppercase"/>
          </label>
          <p className="text-xs leading-5 text-[#68756d]">O desconto será validado antes de abrir o checkout. Em assinaturas com renovação automática, o desconto será mantido em todas as cobranças futuras. No parcelamento anual sem renovação, ele será aplicado somente ao valor desta compra. Cupons de 100% liberam o plano e os créditos automaticamente, sem cobrança no cartão.</p>
          <button className="w-full rounded-xl bg-[#174638] px-5 py-3.5 text-sm font-semibold text-white">Aplicar cupom e continuar para pagamento</button>
        </form>
      </div>
      <div className="mt-7 border-t border-[#e1e7df] pt-6">
        <h2 className="font-semibold text-[#174638]">Pagamento por PIX</h2>
        <p className="mt-1 text-sm text-[#68756d]">Você também pode manter o pagamento manual por PIX, com envio de comprovante e análise pela equipe.</p>
      </div>
      <form action={submitPixProof} encType="multipart/form-data" className="mt-7 space-y-4"><input type="hidden" name="product_id" value={product.id}/><h2 className="font-semibold text-[#174638]">Cupom e pagamento</h2><label className="block text-sm font-medium text-[#53645a]">Código do cupom (opcional)<input name="coupon_code" type="text" maxLength={40} placeholder="Ex.: BOLSA100" autoCapitalize="characters" className="mt-2 block w-full rounded-xl border border-[#dce4dc] px-3 py-3 text-sm uppercase"/></label><p className="text-xs leading-5 text-[#68756d]">O desconto será validado ao enviar. Se o cupom conceder 100% de desconto, sua conta será liberada automaticamente e você não precisará realizar PIX nem anexar comprovante.</p><label className="block text-sm font-medium text-[#53645a]">Comprovante PIX (JPG, PNG, WEBP ou PDF; até 5 MB)<input name="receipt" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="mt-2 block w-full rounded-xl border border-[#dce4dc] p-3 text-sm"/></label><button className="w-full rounded-xl bg-[#174638] px-5 py-3.5 text-sm font-semibold text-white">Aplicar cupom e continuar</button></form></>}
    </section>
  </div></main>;
}
