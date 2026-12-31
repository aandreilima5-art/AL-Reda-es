import {createSupabaseAdminClient} from "@/lib/supabase/admin";
import {OutcomeBar,RankedBars,chartPanel} from "@/components/analytics/performance";
import { getRequestRoleProfile } from "@/lib/workspace-context";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";
import { setAccompanimentMonitor } from "./actions";

export default async function AdminAccompanimentPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const supabase = await createSupabaseServerClient();
  const user=await getRequestUser();
  if (!user) redirect("/login");
  const me=await getRequestRoleProfile(user.id);
  if (me?.role !== "admin") redirect("/");
  const [{ data: people }, { data: monitors }, params] = await Promise.all([
    supabase.from("profiles").select("id,full_name,role").in("role", ["student","corrector","mentor"]).order("full_name"),
    supabase.from("accompaniment_monitor_profiles").select("profile_id,is_enabled,profiles!accompaniment_monitor_profiles_profile_id_fkey(full_name)"),
    searchParams
  ]);
  const admin=createSupabaseAdminClient();
  const [cards,diagnostics,requests,recent]=await Promise.all([admin.from("simulado_auto_submissions").select("id",{count:"exact",head:true}),admin.from("simulado_diagnostics").select("booking_id",{count:"exact",head:true}),admin.from("simulado_sheet_requests").select("id",{count:"exact",head:true}).eq("status","pending"),admin.from("simulado_auto_submissions").select("exam_title,question_count,correct_count,wrong_count,blank_count,annulled_count").order("created_at",{ascending:false}).limit(100)]);
  const validRecent=(recent.data||[]).filter(r=>r.question_count>r.annulled_count);const recentCounts=validRecent.reduce((n,r)=>({correct:n.correct+r.correct_count,wrong:n.wrong+r.wrong_count,blank:n.blank+r.blank_count}),{correct:0,wrong:0,blank:0});const exams=new Map<string,number>();for(const r of validRecent)exams.set(r.exam_title,(exams.get(r.exam_title)||0)+1);
  const active = new Set((monitors || []).filter((m:any) => m.is_enabled).map((m:any) => m.profile_id));
  return <main className="min-h-screen bg-[#f5f6f1] text-[#20382d]">
    <header className="border-b border-[#e1e7df] bg-white"><div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5"><Link href="/admin" className="text-sm font-semibold text-[#174638]">← Painel administrativo</Link><Link href="/acompanhamento-monitor/provas" className="rounded-lg bg-[#174638] px-4 py-2 text-sm font-semibold text-white">Banco de provas</Link><Link href="/acompanhamento-monitor/conferencias" className="text-sm text-[#547365]">Conferências automáticas</Link><Link href="/admin/planos" className="text-sm text-[#547365]">Planos e créditos</Link></div></header>
    <div className="mx-auto max-w-6xl px-6 py-10">
      <div data-rsa-page-title="cluster"><p className="text-xs font-semibold uppercase tracking-[.2em] text-[#668173]">Equipe de simulados</p>
      <h1 className="mt-2 text-3xl font-semibold text-[#173f33]">Monitores de acompanhamento</h1>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-[#68756d]">Promova contas existentes para monitor de acompanhamento de simulados. Essa função é independente de corretor de redação, monitoria de redação e mentor; uma mesma conta pode acumular funções.</p></div>
      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">{[["Conferências registradas",cards.error?"—":cards.count??0],["Diagnósticos registrados",diagnostics.error?"—":diagnostics.count??0],["Cartões pendentes",requests.error?"—":requests.count??0],["Monitores habilitados",active.size]].map(([label,value])=><div key={label} className={chartPanel}><p className="text-xs text-[var(--rsa-muted)]">{label}</p><strong className="mt-2 block text-2xl tabular-nums">{value}</strong></div>)}</div>{!recent.error&&<div className="mt-4 grid gap-3 lg:grid-cols-2"><section className={chartPanel}><h2 className="mb-3 font-semibold">Desempenho coletivo recente</h2><OutcomeBar label={`Questões válidas · ${validRecent.length} conferências`} parts={[{label:"Acertos",value:recentCounts.correct,color:"success"},{label:"Erros",value:recentCounts.wrong,color:"danger"},{label:"Brancos",value:recentCounts.blank,color:"warn"}]}/><p className="mt-3 text-xs text-[var(--rsa-muted)]">Até 100 cartões mais recentes. Inclui repetições; não é TRI nem média por aluno.</p></section><section className={chartPanel}><h2 className="mb-3 font-semibold">Provas mais conferidas nessa amostra</h2><RankedBars rows={[...exams].sort((a,b)=>b[1]-a[1]).slice(0,6).map(([label,value])=>({label,value}))}/></section></div>}
      {params.saved === "1" ? <p role="status" className="mt-5 rounded-xl bg-green-50 p-4 text-sm text-green-800">Permissão atualizada.</p> : null}
      <section className="mt-8 rounded-2xl border border-[#e1e7df] bg-white p-6">
        <h2 className="text-lg font-semibold text-[#174638]">Promover uma conta</h2>
        <form action={setAccompanimentMonitor} className="mt-4 flex flex-col gap-3 sm:flex-row">
          <select name="profile_id" required defaultValue="" className="min-w-0 flex-1 rounded-xl border border-[#dce4dc] bg-white px-4 py-3 text-sm">
            <option value="" disabled>Selecione aluno, corretor ou mentor</option>
            {(people || []).filter(p => !active.has(p.id)).map(p => <option key={p.id} value={p.id}>{p.full_name || "Sem nome"} · {p.role}</option>)}
          </select>
          <input type="hidden" name="enabled" value="true"/>
          <button className="rounded-xl bg-[#174638] px-5 py-3 text-sm font-semibold text-white">Promover monitor</button>
        </form>
      </section>
      <section className="mt-8">
        <h2 className="text-xl font-semibold text-[#174638]">Equipe habilitada ({active.size})</h2>
        <div className="mt-4 space-y-3">{(monitors || []).map((m:any) => <article key={m.profile_id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e1e7df] bg-white p-5">
          <div><p className="font-semibold text-[#174638]">{m.profiles?.full_name || "Monitor sem nome"}</p><p className="mt-1 text-xs text-[#879187]">{m.profile_id} · {m.is_enabled ? "Habilitado" : "Desativado"}</p></div>
          <div className="flex gap-2">
            {m.is_enabled ? <Link href="/acompanhamento-monitor" className="rounded-lg bg-[#174638] px-4 py-2 text-xs font-semibold text-white">Abrir agenda</Link> : null}
            <form action={setAccompanimentMonitor}><input type="hidden" name="profile_id" value={m.profile_id}/><input type="hidden" name="enabled" value={m.is_enabled ? "false" : "true"}/><button className="rounded-lg border border-[#cbd8cd] px-4 py-2 text-xs font-semibold text-[#315e49]">{m.is_enabled ? "Desativar" : "Reativar"}</button></form>
          </div>
        </article>)}</div>
        {!monitors?.length ? <p className="mt-4 rounded-xl border border-dashed border-[#cbd8cd] bg-white p-6 text-sm text-[#68756d]">Nenhum monitor promovido ainda.</p> : null}
      </section>
    </div>
  </main>;
}
