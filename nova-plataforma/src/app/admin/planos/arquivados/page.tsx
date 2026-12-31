import { getRequestRoleProfile } from "@/lib/workspace-context";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";
import { reactivateBillingProduct } from "../actions";
import DeleteInactiveProductButton from "../delete-inactive-product-button";

type Product = { id:string; title:string; price:number; essay_credits:number; monitoring_credits:number; mentorship_credits:number; accompaniment_credits:number };
const money=(v:number)=>Number(v).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});

export default async function ArchivedPlansPage({searchParams}:{searchParams:Promise<{deleted?:string;delete_error?:string;restored?:string}>}) {
 const supabase=await createSupabaseServerClient();
 const user=await getRequestUser();
 if(!user) redirect("/login");
 const profile=await getRequestRoleProfile(user.id);
 if(profile?.role!=="admin") redirect("/");
 const [{data,error},params]=await Promise.all([
  supabase.from("billing_products").select("id,title,price,essay_credits,monitoring_credits,mentorship_credits,accompaniment_credits").eq("is_active",false).order("created_at",{ascending:false}),
  searchParams
 ]);
 const products=(data||[]) as Product[];
 return <main className="min-h-screen bg-[#f5f6f1] text-[#20382d]"><header className="border-b border-[#e1e7df] bg-white"><div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-5"><Link href="/admin/planos" className="text-sm font-semibold text-[#174638]">Gestão de planos</Link><Link href="/admin/planos" className="text-sm text-[#547365]">Voltar aos planos ativos</Link></div></header>
 <div className="mx-auto max-w-7xl px-6 py-10"><div data-rsa-page-title="cluster"><p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#668173]">Arquivo comercial</p><h1 className="mt-2 text-3xl font-semibold text-[#173f33]">Planos arquivados</h1><p className="mt-2 text-sm text-[#68756d]">Planos desativados ficam fora do catálogo. Você pode reativá-los ou excluir os que não possuem histórico ou vínculos.</p></div>
 {params.restored==="1"?<p className="mt-5 rounded-xl bg-green-50 p-4 text-sm text-green-800">Plano reativado com sucesso.</p>:null}
 {params.deleted==="1"?<p className="mt-5 rounded-xl bg-green-50 p-4 text-sm text-green-800">Plano excluído com sucesso.</p>:null}
 {params.delete_error==="linked"?<p role="alert" className="mt-5 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">Este plano possui histórico de compras ou vínculos e não pode ser excluído. Ele permanece arquivado para preservar o histórico financeiro.</p>:null}
 {params.delete_error==="failed"||params.delete_error==="not_found"?<p role="alert" className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-800">Não foi possível excluir este plano. Atualize a página e tente novamente.</p>:null}
 {error?<p className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-700">{error.message}</p>:null}
 <section className="mt-8 space-y-4">{products.map(p=><article key={p.id} className="rounded-2xl border border-[#e1e7df] bg-white p-6"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-semibold text-[#174638]">{p.title}</h2><p className="mt-1 text-sm text-[#68756d]">{money(p.price)} · {p.essay_credits} correções · {p.monitoring_credits} monitoria · {p.mentorship_credits} mentoria · {p.accompaniment_credits} acompanhamento</p><span className="mt-3 inline-block rounded-full bg-gray-100 px-3 py-1 text-xs font-semibold text-gray-600">Arquivado</span></div><div className="flex flex-wrap gap-2"><form action={reactivateBillingProduct}><input type="hidden" name="id" value={p.id}/><button className="rounded-xl bg-[#174638] px-4 py-2.5 text-sm font-semibold text-white">Reativar plano</button></form><DeleteInactiveProductButton productId={p.id} productTitle={p.title}/></div></div></article>)}
 {!products.length&&!error?<p className="rounded-xl border border-dashed border-[#cbd8cd] p-8 text-center text-sm text-[#68756d]">Nenhum plano arquivado no momento.</p>:null}</section></div></main>;
}
