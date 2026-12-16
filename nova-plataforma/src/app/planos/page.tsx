import Link from "next/link";
import MarketingNav from "@/components/marketing-nav";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type Course = { id: string; title: string; slug: string; description: string | null; cover_path: string | null };
type Product = { id: string; course_id: string | null; display_location: string };

export default async function PublicPlansPage({ searchParams }: { searchParams: Promise<{ submitted?: string; scholarship?: string }> }) {
  const supabase = await createSupabaseServerClient();
  const [params, { data: coursesData }, { data: productsData }] = await Promise.all([
    searchParams,
    supabase.from("courses").select("id,title,slug,description,cover_path").eq("status", "published").eq("is_listed", true).order("title"),
    supabase.from("billing_products").select("id,course_id,display_location").eq("is_active", true).not("course_id", "is", null)
  ]);

  const products = (productsData || []) as Product[];
  const courseIdsWithPlans = new Set(products.map(product => product.course_id).filter(Boolean));
  const courses = ((coursesData || []) as Course[]).filter(course => courseIdsWithPlans.has(course.id));

  return <main className="min-h-screen bg-[#EFF8FA] text-[#173B4A]">
    <MarketingNav active="redacao" />
    <div className="mx-auto max-w-5xl px-5 py-8 sm:px-6 sm:py-10">
      <Link href="/" className="text-sm font-semibold text-[#087F9B] hover:underline">← Voltar ao início</Link>
      <p className="mt-6 text-xs font-semibold uppercase tracking-[0.2em] text-[#087F9B]">Redações S.A.</p>
      <h1 className="mt-1 text-3xl font-semibold tracking-tight text-[#173B4A] sm:text-4xl">Planos e serviços</h1>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-[#58717B]">Escolha uma modalidade para conhecer os cursos e as opções disponíveis.</p>

      {params.scholarship ? <p role="status" className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">Bolsa integral aplicada! Seus créditos foram liberados automaticamente na sua conta.</p> : null}
      {params.submitted ? <p role="status" className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">Comprovante enviado com o desconto aplicado! Seu pedido está aguardando análise.</p> : null}

      <div className="mt-5 flex flex-wrap gap-2" role="tablist" aria-label="Modalidade de planos">
        <Link href="/planos" role="tab" aria-selected="true" className="rounded-xl bg-[#087F9B] px-5 py-3 text-sm font-semibold text-white shadow-sm">Planos de redação</Link>
        <Link href="/planos/mentoria" role="tab" aria-selected="false" className="rounded-xl border border-[#D4E8ED] bg-white px-5 py-3 text-sm font-semibold text-[#58717B] hover:bg-[#F4F0FA]">Planos de mentoria</Link>
      </div>

      <div className="mt-5 flex flex-col gap-2">
        {courses.map(course => <Link key={course.id} href={`/planos/curso/${course.slug}`} className="group flex min-h-14 items-center justify-between gap-4 rounded-xl border border-[#D4E8ED] bg-white px-4 py-3 shadow-sm transition hover:border-[#087F9B] hover:shadow-md sm:px-5">
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold text-[#173B4A] sm:text-base">{course.title}</span>
            {course.description ? <span className="mt-0.5 block truncate text-xs text-[#71858D]">{course.description}</span> : null}
          </span>
          <span className="shrink-0 text-sm font-semibold text-[#087F9B] group-hover:translate-x-0.5">Ver planos →</span>
        </Link>)}
        {!courses.length ? <div className="rounded-xl border border-dashed border-[#BFD9E0] bg-white p-8 text-center">
          <p className="font-semibold text-[#173B4A]">Nenhum curso com planos disponíveis</p>
          <p className="mt-1 text-sm text-[#58717B]">Novos cursos aparecerão automaticamente aqui quando forem publicados e tiverem planos ativos associados.</p>
        </div> : null}
      </div>

      <div className="mt-6 rounded-xl border border-[#BFD9E0] bg-[#E5F3F5] p-4 sm:p-5">
        <p className="text-sm font-semibold text-[#173B4A]">Antes de comprar, crie sua conta ou entre na plataforma.</p>
        <p className="mt-1 text-sm leading-5 text-[#58717B]">A compra exige uma conta cadastrada. Se ainda não tiver uma, faça seu cadastro gratuito; sua conta será ativada como aluno somente após a confirmação do pagamento.</p>
        <div className="mt-3 flex flex-wrap gap-2"><Link href="/cadastro" className="rounded-lg bg-[#087F9B] px-4 py-2 text-sm font-semibold text-white">Criar conta</Link><Link href="/login" className="rounded-lg border border-[#087F9B] px-4 py-2 text-sm font-semibold text-[#087F9B]">Já tenho conta</Link></div>
      </div>
    </div>
  </main>;
}
