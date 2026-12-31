import { getRequestRoleProfile } from "@/lib/workspace-context";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";
import { approvePixPayment, rejectPixPayment } from "./actions";

export default async function AdminPaymentsPage({ searchParams }: { searchParams: Promise<{ updated?: string }> }) {
  const supabase = await createSupabaseServerClient();
  const user=await getRequestUser();
  if (!user) redirect("/login");
  const me=await getRequestRoleProfile(user.id);
  if (me?.role !== "admin") redirect("/");
  const [{ data: payments, error }, params] = await Promise.all([
    supabase.from("billing_payments").select("id,student_id,product_title_snapshot,amount,essay_credits_snapshot,monitoring_credits_snapshot,mentorship_credits_snapshot,status,receipt_path,coupon_code_snapshot,discount_percent_snapshot,discount_amount_snapshot,created_at")
      .eq("provider", "manual_pix").order("created_at", { ascending: false }).limit(100),
    searchParams
  ]);
  const ids = [...new Set((payments || []).map(p => p.student_id))];
  const { data: profiles } = ids.length ? await supabase.from("profiles").select("id,full_name").in("id", ids) : { data: [] };
  const names = new Map((profiles || []).map(p => [p.id, p.full_name || "Aluno"]));
  const rows = await Promise.all((payments || []).map(async p => {
    const signed = p.receipt_path ? await supabase.storage.from("pix-proofs").createSignedUrl(p.receipt_path, 3600) : { data: null };
    return { ...p, receiptUrl: signed.data?.signedUrl || null };
  }));
  return <main className="min-h-screen bg-[#f5f6f1] px-5 py-10 text-[#20382d]"><div className="mx-auto max-w-5xl">
    <header className="flex items-center justify-between"><Link href="/admin" className="text-sm font-semibold text-[#477763]">← Painel administrativo</Link><Link href="/admin/pix" className="text-sm font-semibold text-[#477763]">Configurar PIX</Link></header>
    <div data-rsa-page-title="cluster"><h1 className="mt-8 text-3xl font-semibold text-[#173f33]">Comprovantes de PIX</h1>
    <p className="mt-2 text-sm text-[#68756d]">Confira o valor e o comprovante antes de aprovar. A aprovação libera os créditos automaticamente.</p></div>
    {params.updated ? <p className="mt-5 rounded-xl bg-green-50 p-4 text-sm text-green-800">Solicitação atualizada.</p> : null}
    {error ? <p className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-700">{error.message}</p> : null}
    <div className="mt-7 space-y-4">{rows.map(p => <article key={p.id} className="rounded-2xl border border-[#e1e7df] bg-white p-6">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-semibold text-[#174638]">{p.product_title_snapshot}</h2><p className="mt-1 text-sm text-[#68756d]">{names.get(p.student_id) || "Aluno"} · {new Date(p.created_at).toLocaleString("pt-BR", { timeZone: "America/Recife" })}</p><p className="mt-2 text-sm font-semibold text-[#174638]">{Number(p.amount).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} · {p.essay_credits_snapshot+" correção · "+p.monitoring_credits_snapshot+" monitoria · "+p.mentorship_credits_snapshot+" mentoria"}</p>{p.coupon_code_snapshot ? <p className="mt-1 text-xs font-semibold text-emerald-700">Cupom {p.coupon_code_snapshot} · {p.discount_percent_snapshot}% de desconto (−{Number(p.discount_amount_snapshot).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })})</p> : null}</div><span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">{p.status === "pending" ? "Pendente" : p.status === "paid" ? "Aprovado" : "Recusado"}</span></div>
      {p.receiptUrl ? <p className="mt-4"><a href={p.receiptUrl} target="_blank" rel="noreferrer" className="text-sm font-semibold text-[#477763] underline">Abrir comprovante</a></p> : <p className="mt-4 text-sm text-red-600">Comprovante indisponível.</p>}
      {p.status === "pending" ? <div className="mt-5 flex flex-wrap gap-3"><form action={approvePixPayment}><input type="hidden" name="payment_id" value={p.id}/><button className="rounded-xl bg-[#174638] px-4 py-2.5 text-sm font-semibold text-white">Aprovar e liberar créditos</button></form><form action={rejectPixPayment}><input type="hidden" name="payment_id" value={p.id}/><button className="rounded-xl border border-red-200 px-4 py-2.5 text-sm font-semibold text-red-700">Recusar</button></form></div> : null}
    </article>)}</div>
    {!rows.length && !error ? <p className="mt-6 rounded-2xl border border-dashed border-[#cbd8cd] bg-white p-8 text-center text-sm text-[#68756d]">Nenhum comprovante enviado ainda.</p> : null}
  </div></main>;
}
