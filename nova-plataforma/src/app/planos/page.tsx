import Link from "next/link";
import MarketingNav from "@/components/marketing-nav";
import PlansCatalog from "./plans-catalog";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type Course = { id: string; title: string; slug: string; description: string | null };
type Product = {
  id: string; course_id: string | null; title: string; description: string | null;
  product_type: string; price: number | string; essay_credits: number; monitoring_credits: number;
  mentorship_credits: number; accompaniment_credits: number; interval_unit: string | null;
  interval_count: number; display_location: "redacao" | "mentoria" | "both";
};

export default async function PublicPlansPage({ searchParams }: { searchParams: Promise<{ submitted?: string; scholarship?: string }> }) {
  const supabase = await createSupabaseServerClient();
  const [params, { data: coursesData }, { data: productsData }, { data: associationsData }] = await Promise.all([
    searchParams,
    supabase.from("courses").select("id,title,slug,description").eq("status", "published").eq("is_listed", true).order("title"),
    supabase.from("billing_products")
      .select("id,course_id,title,description,product_type,price,essay_credits,monitoring_credits,mentorship_credits,accompaniment_credits,interval_unit,interval_count,display_location")
      .eq("is_active", true).order("created_at", { ascending: false }),
    supabase.from("billing_product_courses").select("product_id,course_id")
  ]);

  const courses = (coursesData || []) as Course[];
  const courseByProduct = new Map((associationsData || []).map((item: {product_id:string;course_id:string}) => [item.product_id, item.course_id]));
  const products = ((productsData || []) as Product[]).map(product => ({
    ...product,
    course_id: courseByProduct.get(product.id) || product.course_id || null
  })).filter(product => product.course_id);

  return <main className="min-h-screen bg-[#EFF8FA] text-[#173B4A]">
    <MarketingNav active="redacao" />
    <div className="mx-auto max-w-6xl px-5 py-8 sm:px-6 sm:py-10">
      <Link href="/" className="text-sm font-semibold text-[#087F9B] hover:underline">← Voltar ao início</Link>
      <p className="mt-6 text-xs font-semibold uppercase tracking-[0.2em] text-[#087F9B]">Redações S.A.</p>
      <h1 className="mt-1 text-3xl font-semibold tracking-tight text-[#173B4A] sm:text-4xl">Planos e serviços</h1>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-[#58717B]">Selecione a modalidade e o curso para visualizar os planos disponíveis.</p>

      {params.scholarship ? <p role="status" className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">Bolsa integral aplicada! Seus créditos foram liberados automaticamente na sua conta.</p> : null}
      {params.submitted ? <p role="status" className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">Comprovante enviado com o desconto aplicado! Seu pedido está aguardando análise.</p> : null}

      <PlansCatalog courses={courses} products={products} />

      <div className="mt-7 rounded-xl border border-[#BFD9E0] bg-[#E5F3F5] p-4 sm:p-5">
        <p className="text-sm font-semibold text-[#173B4A]">Antes de comprar, crie sua conta ou entre na plataforma.</p>
        <p className="mt-1 text-sm leading-5 text-[#58717B]">A compra exige uma conta cadastrada. Se ainda não tiver uma, faça seu cadastro gratuito; sua conta será ativada como aluno somente após a confirmação do pagamento.</p>
        <div className="mt-3 flex flex-wrap gap-2"><Link href="/cadastro" className="rounded-lg bg-[#087F9B] px-4 py-2 text-sm font-semibold text-white">Criar conta</Link><Link href="/login" className="rounded-lg border border-[#087F9B] px-4 py-2 text-sm font-semibold text-[#087F9B]">Já tenho conta</Link></div>
      </div>
    </div>
  </main>;
}
