"use client";

import { useMemo, useState } from "react";
import Link from "next/link";

type Course = { id: string; title: string; slug: string; description: string | null };
type Product = {
  id: string; course_id: string | null; title: string; description: string | null;
  product_type: string; price: number | string; original_price: number | string | null; is_on_sale: boolean; essay_credits: number; monitoring_credits: number;
  mentorship_credits: number; accompaniment_credits: number; private_lesson_credits: number; interactive_monitoring_credits: number; interval_unit: string | null;
  interval_count: number; display_location: "redacao" | "mentoria" | "both";
};

const money = (value: number) => Number(value).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const intervals: Record<string, string> = { week: "semana", month: "mês", year: "ano" };

export default function PlansCatalog({ courses, products }: { courses: Course[]; products: Product[] }) {
  const [mode, setMode] = useState<"redacao" | "mentoria">("redacao");
  const [selectedCourse, setSelectedCourse] = useState<string | null>(null);

  const visibleProducts = useMemo(() => products.filter(product =>
    product.display_location === mode || product.display_location === "both"
  ), [products, mode]);

  const coursesWithPlans = useMemo(() => courses.map(course => ({
    ...course,
    plans: visibleProducts
      .filter(product => product.course_id === course.id)
      .sort((a, b) => Number(a.price ?? 0) - Number(b.price ?? 0) || a.title.localeCompare(b.title, "pt-BR"))
  })).filter(course => course.plans.length > 0), [courses, visibleProducts]);

  const selected = coursesWithPlans.find(course => course.id === selectedCourse) || coursesWithPlans[0] || null;

  function changeMode(next: "redacao" | "mentoria") {
    setMode(next);
    setSelectedCourse(null);
  }

  return <div>
    <div className="mt-5 inline-flex max-w-full rounded-2xl border border-[#D4E8ED] bg-white/80 p-1.5 shadow-sm" role="tablist" aria-label="Modalidade de planos">
      <button type="button" role="tab" aria-selected={mode === "redacao"} onClick={() => changeMode("redacao")} className={`rounded-xl px-5 py-3 text-sm font-semibold transition ${mode === "redacao" ? "bg-[#087F9B] text-white shadow-sm" : "text-[#58717B] hover:bg-[#EFF8FA]"}`}>Planos de redação</button>
      <button type="button" role="tab" aria-selected={mode === "mentoria"} onClick={() => changeMode("mentoria")} className={`rounded-xl px-5 py-3 text-sm font-semibold transition ${mode === "mentoria" ? "bg-[#8A70B8] text-white shadow-sm" : "text-[#756B83] hover:bg-[#F7F4FB]"}`}>Planos de mentoria</button>
    </div>

    <div className="mt-5">
      {coursesWithPlans.length ? <>
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Cursos disponíveis">
          {coursesWithPlans.map(course => <button key={course.id} type="button" role="tab" aria-selected={(selected?.id === course.id)} onClick={() => setSelectedCourse(course.id)} className={`rounded-lg border px-3.5 py-2.5 text-left text-sm font-semibold transition ${selected?.id === course.id ? (mode === "redacao" ? "border-[#087F9B] bg-[#E5F3F5] text-[#075B70]" : "border-[#8A70B8] bg-[#F0EAF7] text-[#684E91]") : "border-[#D4E8ED] bg-white text-[#58717B] hover:border-[#9BBCC5]"}`}>
            {course.title}
          </button>)}
        </div>

        {selected ? <section className="mt-5" aria-live="polite">
          <div className="mb-3">
            <h2 className="text-lg font-semibold text-[#173B4A]">{selected.title}</h2>
            {selected.description ? <p className="mt-1 text-sm text-[#58717B]">{selected.description}</p> : null}
          </div>
          <div className="grid grid-cols-1 items-stretch gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {selected.plans.map(product => <article key={product.id} className={`relative flex min-w-0 flex-col rounded-xl border p-4 shadow-sm transition ${product.is_on_sale ? "border-[#D7B5ED] bg-gradient-to-br from-[#FFF9FF] via-white to-[#F2E8FA] shadow-[0_8px_28px_rgba(138,112,184,0.16)]" : "border-[#D4E8ED] bg-white"}`}>
              <div className="flex items-start justify-between gap-2"><p className={`text-[11px] font-semibold uppercase tracking-wide ${mode === "redacao" ? "text-[#087F9B]" : "text-[#8A70B8]"}`}>{product.product_type === "course_subscription" ? "Acesso ao curso" : product.product_type === "essay_subscription" ? "Plano periódico" : "Pacote de créditos"}</p>{product.is_on_sale ? <span className="rounded-full bg-gradient-to-r from-[#8A55B5] to-[#B56BCB] px-2.5 py-1 text-[10px] font-extrabold tracking-wide text-white shadow-sm">CONDIÇÃO ESPECIAL · {Math.round((1 - Number(product.price) / Number(product.original_price ?? product.price)) * 100)}% OFF</span> : null}</div>
              <h3 className="mt-1.5 text-base font-semibold text-[#173B4A]">{product.title}</h3>
              {product.description ? <p className="mt-1.5 text-xs leading-5 text-[#58717B]">{product.description}</p> : null}
              <div className="mt-3">{product.is_on_sale ? <p className="text-xs font-medium text-[#8A70B8] line-through">{money(Number(product.original_price ?? product.price))}</p> : null}<p className={`text-2xl font-extrabold ${product.is_on_sale ? "text-[#8245A7]" : "text-[#173B4A]"}`}>{money(Number(product.price))}{product.is_on_sale ? <span className="ml-1 text-xs font-semibold text-[#8A70B8]">/ condição especial</span> : null}</p></div>
              <div className="mt-2 flex-1 space-y-1 text-xs text-[#58717B]">
                {product.essay_credits > 0 ? <p><strong className="text-[#087F9B]">{product.essay_credits}</strong> {product.essay_credits === 1 ? "correção de redação" : "correções de redação"}</p> : null}
                {product.monitoring_credits > 0 ? <p><strong className="text-[#075B46]">{product.monitoring_credits}</strong> {product.monitoring_credits === 1 ? "crédito de monitoria" : "créditos de monitoria"}</p> : null}
                {product.mentorship_credits > 0 ? <p><strong>{product.mentorship_credits}</strong> {product.mentorship_credits === 1 ? "crédito de mentoria" : "créditos de mentoria"}</p> : null}
                {product.accompaniment_credits > 0 ? <p><strong>{product.accompaniment_credits}</strong> créditos de correção simulada</p> : null}
                {product.private_lesson_credits > 0 ? <p><strong>{product.private_lesson_credits}</strong> créditos de aula particular</p> : null}
                {product.interactive_monitoring_credits > 0 ? <p><strong>{product.interactive_monitoring_credits}</strong> créditos de monitoria interativa</p> : null}
                {product.product_type === "essay_credit_pack" ? <p>Sem renovação automática.</p> : <p>Periodicidade: {product.interval_count > 1 ? product.interval_count + " " : ""}{intervals[product.interval_unit || "month"]}</p>}
              </div>
              <Link href={"/planos/comprar/" + product.id} className={`mt-4 inline-flex w-full justify-center rounded-lg px-4 py-2.5 text-sm font-semibold text-white transition hover:opacity-90 ${mode === "redacao" ? "bg-[#087F9B]" : "bg-[#8A70B8]"}`}>Escolher plano</Link>
            </article>)}
          </div>
        </section> : null}
      </> : <div className="rounded-xl border border-dashed border-[#BFD9E0] bg-white p-8 text-center">
        <p className="font-semibold text-[#173B4A]">Nenhum plano disponível nesta modalidade</p>
        <p className="mt-1 text-sm text-[#58717B]">Os cursos aparecerão aqui automaticamente quando tiverem planos ativos associados e publicados nesta modalidade.</p>
      </div>}
    </div>
  </div>;
}
