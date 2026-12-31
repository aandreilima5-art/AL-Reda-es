import Link from "next/link";
import { redirect } from "next/navigation";
import { getRequestUser } from "@/lib/supabase/server";
import { getOwnCompensation } from "@/lib/own-compensation";

export const dynamic="force-dynamic";
export default async function OwnCompensationPage(){
  if(!await getRequestUser())redirect("/login");
  const own=await getOwnCompensation();
  return <main className="mx-auto max-w-3xl px-4 py-8 sm:px-8">
    <Link href="/conta" className="text-sm font-semibold underline">Voltar à minha conta</Link>
    <header data-rsa-page-title="cluster" className="mt-4"><h1>Minha remuneração</h1><p>Condições da sua remuneração mensal.</p></header>
    {own?<section className="mt-5 rounded-2xl border border-[var(--rsa-line)] bg-[var(--rsa-surface)] p-6">
      <p className="text-sm font-semibold opacity-80">{own.name}</p>
      <p className="mt-5 text-sm opacity-75">Remuneração fixa mensal</p>
      <p className="mt-1 text-3xl font-bold tabular-nums">{own.fixed.toLocaleString("pt-BR",{style:"currency",currency:"BRL"})}</p>
      {own.productivity&&<><p className="mt-2 text-xl font-semibold">+ produtividade</p><p className="mt-4 text-sm opacity-80">A parcela variável será avaliada e aprovada pela administração no fechamento da competência.</p></>}
    </section>:<section className="mt-5 rounded-2xl border border-[var(--rsa-line)] bg-[var(--rsa-surface)] p-6"><p>Não há remuneração vinculada a esta conta. Se você faz parte da equipe, solicite o vínculo à administração.</p></section>}
  </main>;
}
