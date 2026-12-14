import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createBillingProduct, updateBillingProduct } from "./actions";

type Product = {
  id: string; product_type: string; title: string; description: string | null; course_id?: string | null;
  price: number; essay_credits: number; monitoring_credits: number; mentorship_credits: number; accompaniment_credits: number; interval_unit: string | null;
  interval_count: number; is_active: boolean; display_location: "redacao" | "mentoria" | "both";
};

const intervals: Record<string, string> = { week: "semana(s)", month: "mês(es)", year: "ano(s)" };
const money = (value: number) => Number(value).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function ProductFields({ product, prefix, courses }: { product?: Product; prefix: string; courses: {id:string;title:string}[] }) {
  return <>
    <div><label htmlFor={prefix+"title"} className="mb-1 block text-xs font-semibold text-[#53645a]">Nome do plano</label><input id={prefix+"title"} name="title" required maxLength={100} defaultValue={product?.title || ""} placeholder="Ex.: Plano Essencial" className="w-full rounded-lg border border-[#dce4dc] px-3 py-2.5 text-sm"/></div>
    <div><label htmlFor={prefix+"price"} className="mb-1 block text-xs font-semibold text-[#53645a]">Preço (R$)</label><input id={prefix+"price"} name="price" type="number" min="0.01" max="99999" step="0.01" required defaultValue={product?.price ?? ""} placeholder="49,90" className="w-full rounded-lg border border-[#dce4dc] px-3 py-2.5 text-sm"/></div>
    <div><label htmlFor={prefix+"type"} className="mb-1 block text-xs font-semibold text-[#53645a]">Modalidade</label><select id={prefix+"type"} name="product_type" defaultValue={product?.product_type || "essay_credit_pack"} className="w-full rounded-lg border border-[#dce4dc] bg-white px-3 py-2.5 text-sm"><option value="essay_credit_pack">Pacote avulso de créditos</option><option value="essay_subscription">Assinatura recorrente</option><option value="course_subscription">Acesso a um curso específico</option></select></div>
    <div><label htmlFor={prefix+"course"} className="mb-1 block text-xs font-semibold text-[#53645a]">Curso vinculado (para produto de curso)</label><select id={prefix+"course"} name="course_id" defaultValue={product?.course_id || ""} className="w-full rounded-lg border border-[#dce4dc] bg-white px-3 py-2.5 text-sm"><option value="">Selecione o curso</option>{courses.map(course=><option key={course.id} value={course.id}>{course.title}</option>)}</select></div>
    <div><label htmlFor={prefix+"credits"} className="mb-1 block text-xs font-semibold text-[#53645a]">Créditos de correção</label><input id={prefix+"credits"} name="essay_credits" type="number" min="0" max="10000" step="1" required defaultValue={product?.essay_credits ?? (product?.product_type === "course_subscription" ? 0 : 5)} className="w-full rounded-lg border border-[#dce4dc] px-3 py-2.5 text-sm"/></div><div><label htmlFor={prefix+"monitorcredits"} className="mb-1 block text-xs font-semibold text-[#53645a]">Créditos de monitoria de redação</label><input id={prefix+"monitorcredits"} name="monitoring_credits" type="number" min="0" max="10000" step="1" required defaultValue={product?.monitoring_credits ?? 0} className="w-full rounded-lg border border-[#dce4dc] px-3 py-2.5 text-sm"/></div><div><label htmlFor={prefix+"mentorcredits"} className="mb-1 block text-xs font-semibold text-[#53645a]">Créditos de mentoria</label><input id={prefix+"mentorcredits"} name="mentorship_credits" type="number" min="0" max="10000" step="1" required defaultValue={product?.mentorship_credits ?? 0} className="w-full rounded-lg border border-[#dce4dc] px-3 py-2.5 text-sm"/></div><div><label htmlFor={prefix+"accompcredits"} className="mb-1 block text-xs font-semibold text-[#53645a]">Créditos de acompanhamento de simulados</label><input id={prefix+"accompcredits"} name="accompaniment_credits" type="number" min="0" max="10000" step="1" required defaultValue={product?.accompaniment_credits ?? 0} className="w-full rounded-lg border border-[#dce4dc] px-3 py-2.5 text-sm"/></div>
    <div><label htmlFor={prefix+"displaylocation"} className="mb-1 block text-xs font-semibold text-[#53645a]">Exibir em</label><select id={prefix+"displaylocation"} name="display_location" defaultValue={product?.display_location || "both"} className="w-full rounded-lg border border-[#dce4dc] bg-white px-3 py-2.5 text-sm"><option value="redacao">Somente redação</option><option value="mentoria">Somente mentoria</option><option value="both">Ambas</option></select></div>
    <div><label htmlFor={prefix+"interval"} className="mb-1 block text-xs font-semibold text-[#53645a]">Periodicidade (assinaturas)</label><select id={prefix+"interval"} name="interval_unit" defaultValue={product?.interval_unit || "month"} className="w-full rounded-lg border border-[#dce4dc] bg-white px-3 py-2.5 text-sm"><option value="week">Semanal</option><option value="month">Mensal</option><option value="year">Anual</option></select></div>
    <div><label htmlFor={prefix+"count"} className="mb-1 block text-xs font-semibold text-[#53645a]">A cada quantos períodos</label><input id={prefix+"count"} name="interval_count" type="number" min="1" max="24" step="1" required defaultValue={product?.interval_count ?? 1} className="w-full rounded-lg border border-[#dce4dc] px-3 py-2.5 text-sm"/></div>
    <div className="md:col-span-2"><label htmlFor={prefix+"description"} className="mb-1 block text-xs font-semibold text-[#53645a]">Descrição</label><textarea id={prefix+"description"} name="description" rows={2} maxLength={500} defaultValue={product?.description || ""} placeholder="Explique o que está incluído." className="w-full rounded-lg border border-[#dce4dc] px-3 py-2.5 text-sm"/></div>
    <label className="flex items-center gap-2 text-sm text-[#53645a] md:col-span-2"><input type="checkbox" name="is_active" defaultChecked={product?.is_active ?? true} className="h-4 w-4 accent-[#174638]"/> Plano ativo e visível no catálogo</label>
  </>;
}

export default async function AdminPlansPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (profile?.role !== "admin") redirect("/");
  const [{ data, error }, { data: coursesData }, params] = await Promise.all([
    supabase.from("billing_products").select("id,product_type,title,description,price,essay_credits,monitoring_credits,mentorship_credits,accompaniment_credits,interval_unit,interval_count,is_active,display_location,course_id").order("created_at", { ascending: false }),
    supabase.from("courses").select("id,title").order("title"),
    searchParams
  ]);
  const products = (data || []) as Product[];
  const courses = coursesData || [];
  return <main className="min-h-screen bg-[#f5f6f1] text-[#20382d]">
    <header className="border-b border-[#e1e7df] bg-white"><div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-5"><Link href="/admin" className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#174638] text-sm font-semibold text-[#f3f1e9]">AM</span><span className="text-sm font-semibold text-[#174638]">Painel administrativo</span></Link><Link href="/admin" className="text-sm font-medium text-[#547365]">Voltar ao painel</Link></div></header>
    <div className="mx-auto max-w-7xl px-6 py-10">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#668173]">Gestão comercial</p><h1 className="mt-2 text-3xl font-semibold text-[#173f33]">Planos e pacotes</h1><p className="mt-2 max-w-3xl text-sm leading-6 text-[#68756d]">Crie e altere livremente preços, quantidades e ofertas. Desativar um plano o retira do catálogo sem apagar seu histórico de vendas.</p>
      {params.saved === "1" ? <p role="status" className="mt-5 rounded-xl bg-green-50 p-4 text-sm text-green-800">Plano salvo com sucesso.</p> : null}
      {error ? <p className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-700">{error.message}</p> : null}
      <section className="mt-8 rounded-2xl border border-[#e1e7df] bg-white p-6 sm:p-8"><h2 className="text-lg font-semibold text-[#174638]">Adicionar novo plano</h2><form action={createBillingProduct} className="mt-5 grid gap-4 md:grid-cols-2"><ProductFields prefix="new-" courses={courses} /><div className="md:col-span-2"><button className="rounded-xl bg-[#174638] px-5 py-3 text-sm font-semibold text-white">Cadastrar plano</button></div></form></section>
      <section className="mt-10"><h2 className="text-xl font-semibold text-[#174638]">Ofertas cadastradas ({products.length})</h2><div className="mt-4 space-y-4">{products.map(product => <article key={product.id} className="rounded-2xl border border-[#e1e7df] bg-white p-6"><div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-semibold text-[#174638]">{product.title}</h3><p className="mt-1 text-sm text-[#68756d]">{money(product.price)} · {product.essay_credits+" correção · "+product.monitoring_credits+" monitoria de redação · "+product.mentorship_credits+" mentoria · "+product.accompaniment_credits+" acompanhamento de simulados"} · {product.product_type === "course_subscription" ? "Acesso a curso" : product.product_type === "essay_subscription" ? "Assinatura "+product.interval_count+" "+(intervals[product.interval_unit || "month"]) : "Pacote avulso"}</p></div><span className={product.is_active ? "rounded-full bg-green-50 px-3 py-1 text-xs font-semibold text-green-800" : "rounded-full bg-gray-100 px-3 py-1 text-xs font-semibold text-gray-600"}>{product.is_active ? "Ativo" : "Inativo"}</span></div><form action={updateBillingProduct} className="grid gap-4 border-t border-[#edf0eb] pt-5 md:grid-cols-2"><input type="hidden" name="id" value={product.id}/><ProductFields product={product} prefix={product.id+"-"}/><div className="md:col-span-2"><button className="rounded-xl border border-[#cbd8cd] px-4 py-2.5 text-sm font-semibold text-[#174638]">Salvar alterações</button></div></form></article>)}</div>{!products.length && !error ? <p className="mt-4 rounded-xl border border-dashed border-[#cbd8cd] p-8 text-center text-sm text-[#68756d]">Nenhum plano cadastrado. Crie o primeiro acima.</p> : null}</section>
      <p className="mt-8 text-xs leading-5 text-[#78857b]">Correção, monitoria de redação, acompanhamento de simulados e mentoria possuem carteiras independentes.</p>
    </div>
  </main>;
}
