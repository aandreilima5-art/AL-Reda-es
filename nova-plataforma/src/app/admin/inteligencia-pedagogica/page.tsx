import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type Snapshot={id:string;student_id:string;course_id:string|null;axis_id:string|null;axis_name:string|null;theme_title:string|null;total_score:number|null;c1_score:number|null;c2_score:number|null;c3_score:number|null;c4_score:number|null;c5_score:number|null;completed_at:string};
const competencies=[["C1","c1_score"],["C2","c2_score"],["C3","c3_score"],["C4","c4_score"],["C5","c5_score"]] as const;
const avg=(values:number[])=>values.length?values.reduce((a,b)=>a+b,0)/values.length:null;
const fmt=(n:number|null)=>n===null?"—":Math.round(n).toLocaleString("pt-BR");
const bar=(n:number|null,max:number)=>n===null?0:Math.max(0,Math.min(100,n/max*100));

export default async function PedagogicalIntelligencePage({searchParams}:{searchParams:Promise<{course?:string;axis?:string;period?:string}>}) {
  const params=await searchParams;
  const supabase=await createSupabaseServerClient();
  const {data:{user}}=await supabase.auth.getUser();
  if(!user) redirect("/login");
  const {data:profile}=await supabase.from("profiles").select("role").eq("id",user.id).single();
  if(profile?.role!=="admin") redirect("/");
  const [{data:courseRows},{data:axisRows}]=await Promise.all([
    supabase.from("courses").select("id,title").order("title"),
    supabase.from("essay_axes").select("id,name").eq("is_active",true).order("name")
  ]);
  let query=supabase.from("essay_performance_snapshots").select("*").order("completed_at",{ascending:false}).limit(2000);
  if(params.course) query=query.eq("course_id",params.course);
  if(params.axis) query=query.eq("axis_id",params.axis);
  const {data,error}=await query;
  const rows=(data||[]) as Snapshot[];
  const days=Number(params.period||"90");
  const cutoff=new Date(Date.now()-days*86400000);
  const current=rows.filter(r=>new Date(r.completed_at)>=cutoff);
  const priorCutoff=new Date(cutoff.getTime()-days*86400000);
  const previous=rows.filter(r=>new Date(r.completed_at)>=priorCutoff&&new Date(r.completed_at)<cutoff);
  const scores=current.map(r=>Number(r.total_score)).filter(Number.isFinite);
  const avgTotal=avg(scores);
  const competenceData=competencies.map(([label,key])=>({label,score:avg(current.map(r=>r[key]===null?NaN:Number(r[key])).filter(Number.isFinite)),prior:avg(previous.map(r=>r[key]===null?NaN:Number(r[key])).filter(Number.isFinite))}));
  const byAxis=new Map<string,Snapshot[]>();
  const byTheme=new Map<string,Snapshot[]>();
  for(const r of current){const a=r.axis_name||"Sem eixo";byAxis.set(a,[...(byAxis.get(a)||[]),r]);const t=r.theme_title||"Tema livre";byTheme.set(t,[...(byTheme.get(t)||[]),r]);}
  const axisStats=[...byAxis.entries()].map(([name,list])=>({name,count:list.length,score:avg(list.map(r=>Number(r.total_score)).filter(Number.isFinite))})).sort((a,b)=>(a.score??9999)-(b.score??9999));
  const themeStats=[...byTheme.entries()].map(([name,list])=>({name,count:list.length,score:avg(list.map(r=>Number(r.total_score)).filter(Number.isFinite))})).sort((a,b)=>(a.score??9999)-(b.score??9999)).slice(0,12);
  const regressed=competenceData.filter(c=>c.score!==null&&c.prior!==null&&c.score<c.prior-10);
  const lowAxes=axisStats.filter(a=>a.count>=5&&a.score!==null&&a.score<700);
  const lowThemes=themeStats.filter(t=>t.count>=5&&t.score!==null&&t.score<700);
  return <main className="min-h-screen bg-[#071827] text-slate-100"><header className="border-b border-white/10 bg-[#0b2033]"><div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-5"><Link href="/admin" className="text-sm font-semibold text-[#8af5d2]">← Painel administrativo</Link><Link href="/admin/temas" className="rounded-xl bg-violet-400/15 px-4 py-2 text-sm font-semibold text-violet-200">Banco de Temas e Eixos</Link></div></header>
  <div className="mx-auto max-w-7xl px-6 py-9"><p className="text-xs font-bold uppercase tracking-[.2em] text-[#69f0c4]">Dados para decisões pedagógicas</p><h1 className="mt-2 text-3xl font-black">Inteligência Pedagógica</h1><p className="mt-2 max-w-3xl text-sm leading-6 text-slate-400">Desempenho coletivo por tema, eixo e competência. Os indicadores consideram correções concluídas e mostram a quantidade de redações usada em cada análise.</p>
  <form className="mt-7 grid gap-3 rounded-2xl border border-white/10 bg-[#10283d] p-4 sm:grid-cols-3"><select name="course" defaultValue={params.course||""} className="rounded-xl border border-white/10 bg-[#071827] px-3 py-3 text-sm"><option value="">Todos os cursos</option>{(courseRows||[]).map(c=><option key={c.id} value={c.id}>{c.title}</option>)}</select><select name="axis" defaultValue={params.axis||""} className="rounded-xl border border-white/10 bg-[#071827] px-3 py-3 text-sm"><option value="">Todos os eixos</option>{(axisRows||[]).map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select><div className="flex gap-2"><select name="period" defaultValue={String(days)} className="min-w-0 flex-1 rounded-xl border border-white/10 bg-[#071827] px-3 py-3 text-sm"><option value="30">Últimos 30 dias</option><option value="90">Últimos 90 dias</option><option value="180">Últimos 180 dias</option><option value="365">Últimos 12 meses</option></select><button className="rounded-xl bg-[#69f0c4] px-4 py-3 text-sm font-bold text-[#092033]">Filtrar</button></div></form>
  {error?<p className="mt-6 rounded-xl bg-red-500/10 p-4 text-sm text-red-200">Não foi possível carregar os indicadores: {error.message}. Confirme se a migration de inteligência pedagógica foi aplicada.</p>:null}
  <section className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><div className="rounded-2xl border border-white/10 bg-[#10283d] p-5"><p className="text-xs text-slate-400">Redações corrigidas no período</p><p className="mt-2 text-3xl font-black">{current.length}</p></div><div className="rounded-2xl border border-white/10 bg-[#10283d] p-5"><p className="text-xs text-slate-400">Média geral</p><p className="mt-2 text-3xl font-black">{fmt(avgTotal)}</p></div><div className="rounded-2xl border border-white/10 bg-[#10283d] p-5"><p className="text-xs text-slate-400">Competências em regressão</p><p className="mt-2 text-3xl font-black">{regressed.length}</p></div><div className="rounded-2xl border border-white/10 bg-[#10283d] p-5"><p className="text-xs text-slate-400">Eixos prioritários (mín. 5 redações)</p><p className="mt-2 text-3xl font-black">{lowAxes.length}</p></div></section>
  <section className="mt-7 grid gap-6 xl:grid-cols-2"><div className="rounded-2xl border border-white/10 bg-[#10283d] p-5"><h2 className="text-lg font-bold">Desempenho por competência</h2><p className="mt-1 text-xs text-slate-400">Média atual comparada ao período anterior equivalente · escala de 0 a 200.</p><div className="mt-5 space-y-4">{competenceData.map(c=><div key={c.label}><div className="mb-1 flex justify-between text-sm"><span className="font-bold">{c.label}</span><span>{fmt(c.score)} <span className="text-xs text-slate-500">/ 200</span></span></div><div className="h-3 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-violet-400" style={{width:bar(c.score,200)+"%"}}/></div><p className="mt-1 text-xs text-slate-400">Período anterior: {fmt(c.prior)} {c.score!==null&&c.prior!==null?<span className={c.score<c.prior-10?"text-rose-300":c.score>c.prior+10?"text-emerald-300":"text-slate-400"}>{c.score-c.prior>10?"· Evolução":c.score-c.prior< -10?"· Regressão":"· Estável"}</span>:null}</p></div>)}</div></div>
  <div className="rounded-2xl border border-white/10 bg-[#10283d] p-5"><h2 className="text-lg font-bold">Desempenho por eixo</h2><p className="mt-1 text-xs text-slate-400">Menores médias primeiro. A prioridade só é sinalizada com pelo menos cinco redações.</p><div className="mt-5 space-y-4">{axisStats.length?axisStats.map(a=><div key={a.name}><div className="mb-1 flex justify-between gap-3 text-sm"><span className="font-semibold">{a.name}</span><span>{fmt(a.score)} · {a.count} redações</span></div><div className="h-3 overflow-hidden rounded-full bg-white/10"><div className={"h-full rounded-full "+(a.score!==null&&a.score<700?"bg-rose-400":"bg-[#69f0c4]")} style={{width:bar(a.score,1000)+"%"}}/></div></div>):<p className="text-sm text-slate-400">Ainda não há temas com eixo associado nas correções concluídas.</p>}</div></div></section>
  <section className="mt-7 rounded-2xl border border-white/10 bg-[#10283d] p-5"><h2 className="text-lg font-bold">Temas que merecem atenção</h2><p className="mt-1 text-xs text-slate-400">Temas com média mais baixa; sinalização de prioridade exige pelo menos cinco redações.</p><div className="mt-4 overflow-x-auto"><table className="w-full min-w-[560px] text-left text-sm"><thead className="text-xs text-slate-400"><tr><th className="py-2">Tema</th><th className="py-2">Média</th><th className="py-2">Redações</th><th className="py-2">Diagnóstico</th></tr></thead><tbody>{themeStats.map(t=><tr key={t.name} className="border-t border-white/10"><td className="py-3 pr-4">{t.name}</td><td className="py-3">{fmt(t.score)}</td><td className="py-3">{t.count}</td><td className="py-3">{t.count<5?"Amostra pequena":t.score!==null&&t.score<700?"Priorizar revisão":"Desempenho adequado"}</td></tr>)}</tbody></table>{themeStats.length===0?<p className="py-4 text-sm text-slate-400">Nenhuma redação corrigida no período.</p>:null}</div></section>
  <section className="mt-7 rounded-2xl border border-violet-300/20 bg-violet-400/10 p-5"><h2 className="font-bold text-violet-100">Oportunidades de intervenção pedagógica</h2>{lowAxes.length||regressed.length||lowThemes.length?<ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-slate-200">{lowAxes.map(a=><li key={a.name}>Reforçar o eixo <strong>{a.name}</strong>: média {fmt(a.score)} em {a.count} redações.</li>)}{regressed.map(c=><li key={c.label}>Revisar a {c.label}: queda de {fmt(c.prior)} para {fmt(c.score)} em relação ao período anterior.</li>)}{lowThemes.map(t=><li key={t.name}>Considerar uma aula de aprofundamento sobre “{t.name}”.</li>)}</ul>:<p className="mt-2 text-sm text-slate-300">Ainda não há amostra suficiente para sugerir uma intervenção. Cadastre eixos, associe temas e registre notas por competência nas correções.</p>}</section>
  <p className="mt-5 text-xs leading-5 text-slate-500">A regressão coletiva compara a média do período selecionado com o período imediatamente anterior, de mesma duração. As notas de competência são consideradas somente quando informadas pelo corretor. A visão por turma e exportação detalhada serão habilitadas em uma etapa complementar, após validar a coleta dos dados.</p>
  </div></main>;
}
