import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { savePixSettings } from "./actions";

export default async function AdminPixPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (profile?.role !== "admin") redirect("/");
  const [{ data }, params] = await Promise.all([
    supabase.from("billing_payment_settings").select("*").eq("id", true).single(),
    searchParams
  ]);
  return <main className="min-h-screen bg-[#f5f6f1] px-5 py-10 text-[#20382d]"><div className="mx-auto max-w-2xl">
    <Link href="/admin" className="text-sm font-semibold text-[#477763]">← Painel administrativo</Link>
    <h1 className="mt-8 text-3xl font-semibold text-[#173f33]">Configurar recebimento por PIX</h1>
    <p className="mt-2 text-sm leading-6 text-[#68756d]">Esses dados serão exibidos aos alunos na página de compra. Use uma chave PIX da conta que receberá os pagamentos.</p>
    {params.saved ? <p className="mt-5 rounded-xl bg-green-50 p-4 text-sm text-green-800">Dados PIX salvos.</p> : null}
    <form action={savePixSettings} className="mt-7 space-y-4 rounded-2xl border border-[#e1e7df] bg-white p-6">
      <label className="block text-sm font-medium text-[#53645a]">Chave PIX<input name="pix_key" required defaultValue={data?.pix_key || ""} className="mt-1 w-full rounded-lg border border-[#dce4dc] px-3 py-3"/></label>
      <label className="block text-sm font-medium text-[#53645a]">Tipo da chave<select name="pix_key_type" defaultValue={data?.pix_key_type || "CPF/CNPJ"} className="mt-1 w-full rounded-lg border border-[#dce4dc] bg-white px-3 py-3"><option>CPF/CNPJ</option><option>E-mail</option><option>Telefone</option><option>Chave aleatória</option></select></label>
      <label className="block text-sm font-medium text-[#53645a]">Titular da conta<input name="pix_holder" defaultValue={data?.pix_holder || ""} className="mt-1 w-full rounded-lg border border-[#dce4dc] px-3 py-3"/></label>
      <label className="block text-sm font-medium text-[#53645a]">Banco ou instituição<input name="pix_bank" defaultValue={data?.pix_bank || ""} className="mt-1 w-full rounded-lg border border-[#dce4dc] px-3 py-3"/></label>
      <label className="block text-sm font-medium text-[#53645a]">Instruções adicionais<textarea name="payment_instructions" rows={4} defaultValue={data?.payment_instructions || ""} placeholder="Ex.: informe o nome completo na descrição do PIX." className="mt-1 w-full rounded-lg border border-[#dce4dc] px-3 py-3"/></label>
      <button className="rounded-xl bg-[#174638] px-5 py-3 text-sm font-semibold text-white">Salvar dados do PIX</button>
    </form>
  </div></main>;
}
