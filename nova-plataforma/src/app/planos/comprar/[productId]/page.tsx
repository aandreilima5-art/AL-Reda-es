import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { submitPixProof } from "./actions";

const money = (value: number) => Number(value).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export default async function PixPurchasePage({ params }: { params: Promise<{ productId: string }> }) {
  const { productId } = await params;
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: product } = await supabase.from("billing_products")
    .select("id,title,description,price,essay_credits,mentorship_credits,product_type,interval_unit,interval_count")
    .eq("id", productId).eq("is_active", true).single();
  if (!product) notFound();
  const { data: profile } = user ? await supabase.from("profiles").select("role").eq("id", user.id).single() : { data: null };
  if (user && profile?.role !== "student") redirect("/");
  const { data: pix } = await supabase.from("billing_payment_settings")
    .select("pix_key,pix_key_type,pix_holder,pix_bank,payment_instructions").eq("id", true).maybeSingle();

  return <main className="min-h-screen bg-[#f5f6f1] px-5 py-12 text-[#20382d]"><div className="mx-auto max-w-2xl">
    <Link href="/planos" className="text-sm font-semibold text-[#477763]">← Voltar aos planos</Link>
    <section className="mt-7 rounded-3xl border border-[#e1e7df] bg-white p-7 sm:p-9">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#668173]">Pagamento por PIX</p>
      <h1 className="mt-2 text-3xl font-semibold text-[#173f33]">{product.title}</h1>
      <p className="mt-2 text-sm text-[#68756d]">{product.description || (product.product_type === "mentorship_credit_pack" ? "Créditos exclusivos para sessões de mentoria." : "Créditos para envio de redações.")}</p>
      <p className="mt-5 text-3xl font-semibold text-[#174638]">{money(Number(product.price))}</p>
      <p className="mt-1 text-sm text-[#68756d]">{product.product_type === "mentorship_credit_pack" ? product.mentorship_credits+" créditos de mentoria" : product.essay_credits+" créditos de correção"}</p>
      <div className="mt-7 rounded-2xl bg-[#f3f6f1] p-5">
        <h2 className="font-semibold text-[#174638]">Dados para transferência</h2>
        {pix?.pix_key ? <><p className="mt-3 text-sm text-[#53645a]">Chave PIX ({pix.pix_key_type || "tipo não informado"})</p><p className="mt-1 break-all text-lg font-semibold text-[#174638]">{pix.pix_key}</p>{pix.pix_holder ? <p className="mt-2 text-sm text-[#53645a]">Titular: {pix.pix_holder}</p> : null}{pix.pix_bank ? <p className="text-sm text-[#53645a]">Instituição: {pix.pix_bank}</p> : null}</> : <p className="mt-3 text-sm text-[#68756d]">Os dados do PIX ainda não foram configurados. Entre em contato com o administrador.</p>}
        {pix?.payment_instructions ? <p className="mt-3 whitespace-pre-line text-sm leading-6 text-[#53645a]">{pix.payment_instructions}</p> : null}
      </div>
      {!user ? <div className="mt-7 rounded-xl border border-[#dce4dc] p-5"><p className="text-sm text-[#53645a]">Para comprar, primeiro crie sua conta gratuita de aluno ou entre em uma conta existente.</p><div className="mt-4 flex flex-wrap gap-3"><Link href="/cadastro" className="rounded-xl bg-[#174638] px-4 py-3 text-sm font-semibold text-white">Criar conta</Link><Link href="/login" className="rounded-xl border border-[#cbd8cd] px-4 py-3 text-sm font-semibold text-[#174638]">Entrar</Link></div></div> :
      <form action={submitPixProof} encType="multipart/form-data" className="mt-7 space-y-4"><input type="hidden" name="product_id" value={product.id}/><h2 className="font-semibold text-[#174638]">Enviar comprovante</h2><p className="text-sm leading-6 text-[#68756d]">Após realizar o PIX, anexe o comprovante. O pedido ficará pendente até a conferência do administrador. Os créditos serão liberados somente após a aprovação.</p><label className="block text-sm font-medium text-[#53645a]">Comprovante (JPG, PNG, WEBP ou PDF; até 5 MB)<input required name="receipt" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="mt-2 block w-full rounded-xl border border-[#dce4dc] p-3 text-sm"/></label><button disabled={!pix?.pix_key} className="w-full rounded-xl bg-[#174638] px-5 py-3.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">Enviar comprovante para análise</button></form>}
    </section>
  </div></main>;
}
