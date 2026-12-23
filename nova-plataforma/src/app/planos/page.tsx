import Link from "next/link";
import MarketingNav from "@/components/marketing-nav";
import PlansCatalog from "./plans-catalog";
import { PlansBrandProvider } from "@/components/plans-brand-context";
import { PlansBrandName } from "@/components/marketing-identity";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type Course = { id: string; title: string; slug: string; description: string | null };
type PaymentOption = { id: string; product_id: string; code: string; title: string; price: number | string; original_price: number | string; is_on_sale: boolean; sale_price: number | string | null; monthly_mentorship_credits: number; installment_count: number | null };
type Product = {
  id: string; course_id: string | null; title: string; description: string | null;
  product_type: string; price: number | string; original_price: number | string | null; is_on_sale: boolean; essay_credits: number; monitoring_credits: number;
  mentorship_credits: number; accompaniment_credits: number; private_lesson_credits: number; interactive_monitoring_credits: number; interval_unit: string | null;
  interval_count: number; display_location: "redacao" | "mentoria" | "both";
};

export default async function PublicPlansPage({ searchParams }: { searchParams: Promise<{ submitted?: string; scholarship?: string }> }) {
  const supabase = await createSupabaseServerClient();
  const [params, { data: coursesData }, { data: productsData }, { data: associationsData }, { data: paymentOptionsData }] = await Promise.all([
    searchParams,
    supabase.from("courses").select("id,title,slug,description").eq("status", "published").eq("is_listed", true).order("title"),
    supabase.from("billing_products")
      .select("id,course_id,title,description,product_type,price,original_price,is_on_sale,essay_credits,monitoring_credits,mentorship_credits,accompaniment_credits,private_lesson_credits,interactive_monitoring_credits,interval_unit,interval_count,display_location,featured_payment_option_code")
      .eq("is_active", true).order("created_at", { ascending: false }),
    supabase.from("billing_product_courses").select("product_id,course_id"),
    supabase.from("billing_product_payment_options").select("id,product_id,code,title,price,original_price,is_on_sale,sale_price,monthly_mentorship_credits,installment_count").eq("is_active", true).order("display_order").order("created_at")
  ]);

  const publishedCourses = (coursesData || []) as Course[];
  const courseByProduct = new Map((associationsData || []).map((item: {product_id:string;course_id:string}) => [item.product_id, item.course_id]));
  const publishedCourseIds = new Set(publishedCourses.map(course => course.id));
  const rawProducts = ((productsData || []) as Product[]).map(product => ({
    ...product,
    display_location: product.display_location || "both",
    course_id: courseByProduct.get(product.id) || product.course_id || null
  }));
  // Keep active plans visible even when an older product has no valid course association
  // or its associated course is not currently listed in the public catalog.
  const unassignedProducts = rawProducts.filter(product => !product.course_id || !publishedCourseIds.has(product.course_id));
  const courses = unassignedProducts.length
    ? [...publishedCourses, { id: "__other_plans__", title: "Outros planos", slug: "outros-planos", description: "Planos disponíveis sem vínculo com um curso publicado." }]
    : publishedCourses;
  const products = rawProducts.map(product => ({
    ...product,
    course_id: product.course_id && publishedCourseIds.has(product.course_id) ? product.course_id : "__other_plans__"
  }));

  return <PlansBrandProvider><main className="min-h-screen bg-[#EFF8FA] text-[#173B4A]">
    <MarketingNav active="redacao" />
    <div className="mx-auto max-w-6xl px-5 py-8 sm:px-6 sm:py-10">
      <Link href="/" className="text-sm font-semibold text-[#087F9B] hover:underline">← Voltar ao início</Link>
      <p className="mt-6 text-xs font-semibold uppercase tracking-[0.2em] text-[#087F9B]"><PlansBrandName/></p>
      <h1 className="mt-1 text-3xl font-semibold tracking-tight text-[#173B4A] sm:text-4xl">Planos e serviços</h1>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-[#58717B]">Selecione a modalidade e o curso para visualizar os planos disponíveis.</p>

      {params.scholarship ? <p role="status" className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">Bolsa integral aplicada! Seus créditos foram liberados automaticamente na sua conta.</p> : null}
      {params.submitted ? <p role="status" className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">Comprovante enviado com o desconto aplicado! Seu pedido está aguardando análise.</p> : null}

      <div style={{ backgroundColor: "#DDF3F6", border: "1px solid #8CCBD7", color: "#123B4A", opacity: 1 }} className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3 shadow-sm">
        <div className="min-w-0">
          <p style={{ color: "#123B4A", opacity: 1, fontWeight: 800 }} className="text-sm">Ainda não tem conta?</p>
          <p style={{ color: "#315967", opacity: 1 }} className="mt-0.5 text-xs leading-5">Cadastre-se gratuitamente para comprar um plano.</p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <Link href="/cadastro" style={{ backgroundColor: "#087F9B", color: "#FFFFFF", opacity: 1, fontWeight: 800 }} className="rounded-lg px-3.5 py-2 text-xs hover:brightness-90">Criar conta</Link>
          <Link href="/login" style={{ backgroundColor: "#FFFFFF", border: "1px solid #087F9B", color: "#075B70", opacity: 1, fontWeight: 800 }} className="rounded-lg px-3.5 py-2 text-xs hover:brightness-95">Já tenho conta</Link>
        </div>
      </div>

      <PlansCatalog courses={courses} products={products} paymentOptions={(paymentOptionsData || []) as PaymentOption[]} />
    </div>
  </main></PlansBrandProvider>;
}
