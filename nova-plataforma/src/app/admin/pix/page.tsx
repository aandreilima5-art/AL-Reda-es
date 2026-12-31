import { getRequestRoleProfile } from "@/lib/workspace-context";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";
import { savePixSettings } from "./actions";
import { approvePixPayment, rejectPixPayment } from "../pagamentos/actions";

export default async function AdminPixPage({ searchParams }: { searchParams: Promise<{ saved?: string; updated?: string }> }) {
  const supabase = await createSupabaseServerClient();
  const user=await getRequestUser();
  if (!user) redirect("/login");
  const profile=await getRequestRoleProfile(user.id);
  if (profile?.role !== "admin") redirect("/");

  const [{ data: settings }, { data: payments, error }, params] = await Promise.all([
    supabase.from("billing_payment_settings").select("*").eq("id", true).single(),
    supabase.from("billing_payments").select("id,student_id,product_title_snapshot,amount,essay_credits_snapshot,monitoring_credits_snapshot,mentorship_credits_snapshot,status,receipt_path,coupon_code_snapshot,discount_percent_snapshot,discount_amount_snapshot,created_at")
      .eq("provider", "manual_pix").order("created_at", { ascending: false }).limit(100),
    searchParams
  ]);
  const ids = [...new Set((payments || []).map(p => p.student_id))];
  const { data: profiles } = ids.length ? await supabase.from("profiles").select("id,full_name").in("id", ids) : { data: [] };
  const names = new Map((profiles || []).map(p => [p.id, p.full_name || "Aluno"]));
  const rows = await Promise.all((payments || []).map(async payment => {
    const signed = payment.receipt_path ? await supabase.storage.from("pix-proofs").createSignedUrl(payment.receipt_path, 3600) : { data: null };
    return { ...payment, receiptUrl: signed.data?.signedUrl || null };
  }));

  return <main className="min-h-screen bg-[#f5f6f1] px-5 py-10 text-[#20382d]"><div className="mx-auto max-w-5xl">
    <Link href="/admin" className="text-sm font-semibold text-[#477763]">← Painel administrativo</Link>
    <div data-rsa-page-title="cluster"><h1 className="mt-8 text-3xl font-semibold text-[#173f33]">Gestão de pagamentos PIX</h1>
    <p className="mt-2 text-sm leading-6 text-[#68756d]">Configure os dados de recebimento e acompanhe os comprovantes enviados pelos alunos nesta mesma página.</p></div>
    {params.saved ? <p className="mt-5 rounded-xl bg-green-50 p-4 text-sm text-green-800">Dados PIX salvos.</p> : null}
    {params.updated ? <p className="mt-5 rounded-xl bg-green-50 p-4 text-sm text-green-800">Solicitação atualizada.</p> : null}

    <section className="mt-7 rounded-2xl border border-[#e1e7df] bg-white p-6 sm:p-8">
      <h2 className="text-xl font-semibold text-[#174638]">Configurações de recebimento</h2>
      <p className="mt-1 text-sm text-[#68756d]">Esses dados serão exibidos aos alunos na página de compra.</p>
      <form action={savePixSettings} className="mt-5 grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-medium text-[#53645a] sm:col-span-2">Chave PIX<input name="pix_key" required defaultValue={settings?.pix_key || ""} className="mt-1 w-full rounded-lg border border-[#dce4dc] px-3 py-3"/></label>
        <label className="block text-sm font-medium text-[#53645a]">Tipo da chave<select name="pix_key_type" defaultValue={settings?.pix_key_type || "CPF/CNPJ"} className="mt-1 w-full rounded-lg border border-[#dce4dc] bg-white px-3 py-3"><option>CPF/CNPJ</option><option>E-mail</option><option>Telefone</option><option>Chave aleatória</option></select></label>
        <label className="block text-sm font-medium text-[#53645a]">Titular da conta<input name="pix_holder" defaultValue={settings?.pix_holder || ""} className="mt-1 w-full rounded-lg border border-[#dce4dc] px-3 py-3"/></label>
        <label className="block text-sm font-medium text-[#53645a]">Banco ou instituição<input name="pix_bank" defaultValue={settings?.pix_bank || ""} className="mt-1 w-full rounded-lg border border-[#dce4dc] px-3 py-3"/></label>
        <label className="block text-sm font-medium text-[#53645a] sm:col-span-2">Instruções adicionais<textarea name="payment_instructions" rows={3} defaultValue={settings?.payment_instructions || ""} placeholder="Ex.: informe o nome completo na descrição do PIX." className="mt-1 w-full rounded-lg border border-[#dce4dc] px-3 py-3"/></label>
        <div className="sm:col-span-2"><button className="rounded-xl bg-[#174638] px-5 py-3 text-sm font-semibold text-white">Salvar dados do PIX</button></div>
      </form>
    </section>

    <section className="mt-10">
      <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-xl font-semibold text-[#173f33]">Comprovantes recebidos</h2><p className="mt-1 text-sm text-[#68756d]">Confira o valor e o comprovante antes de aprovar. A aprovação libera os créditos automaticamente.</p></div><span className="rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-[#477763]">{rows.length} registro(s)</span></div>
      {error ? <p className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-700">{error.message}</p> : null}
      <div className="mt-5 space-y-4">{rows.map(payment => <article key={payment.id} className="rounded-2xl border border-[#e1e7df] bg-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-semibold text-[#174638]">{payment.product_title_snapshot}</h3><p className="mt-1 text-sm text-[#68756d]">{names.get(payment.student_id) || "Aluno"} · {new Date(payment.created_at).toLocaleString("pt-BR", { timeZone: "America/Recife" })}</p><p className="mt-2 text-sm font-semibold text-[#174638]">{Number(payment.amount).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} · {payment.essay_credits_snapshot} correção · {payment.monitoring_credits_snapshot} monitoria · {payment.mentorship_credits_snapshot} mentoria</p>{payment.coupon_code_snapshot ? <p className="mt-1 text-xs font-semibold text-emerald-700">Cupom {payment.coupon_code_snapshot} · {payment.discount_percent_snapshot}% de desconto (−{Number(payment.discount_amount_snapshot).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })})</p> : null}</div><span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">{payment.status === "pending" ? "Pendente" : payment.status === "paid" ? "Aprovado" : "Recusado"}</span></div>
        {payment.receiptUrl ? <p className="mt-4"><a href={payment.receiptUrl} target="_blank" rel="noreferrer" className="text-sm font-semibold text-[#477763] underline">Abrir comprovante</a></p> : <p className="mt-4 text-sm text-red-600">Comprovante indisponível.</p>}
        {payment.status === "pending" ? <div className="mt-5 flex flex-wrap gap-3"><form action={approvePixPayment}><input type="hidden" name="payment_id" value={payment.id}/><button className="rounded-xl bg-[#174638] px-4 py-2.5 text-sm font-semibold text-white">Aprovar e liberar créditos</button></form><form action={rejectPixPayment}><input type="hidden" name="payment_id" value={payment.id}/><button className="rounded-xl border border-red-200 px-4 py-2.5 text-sm font-semibold text-red-700">Recusar</button></form></div> : null}
      </article>)}</div>
      {!rows.length && !error ? <p className="mt-5 rounded-2xl border border-dashed border-[#cbd8cd] bg-white p-8 text-center text-sm text-[#68756d]">Nenhum comprovante enviado ainda.</p> : null}
    </section>
  </div></main>;
}
