import Link from "next/link";
import {PenLine,Video,Users,FileChartColumn} from "lucide-react";
import {requirePartner,getScopedStudents,getScopedClasses} from "@/lib/partnerships/server";
import {loadResults,summarize,loadCredits} from "@/lib/partnerships/results";
import {Portal,Suspended,Metric,History,card,action} from "./ui";
export default async function PartnerHome(){
 const ctx=await requirePartner();const {member,institution,active,db}=ctx;if(!active)return <Suspended institution={institution}/>;
 const classes=await getScopedClasses(ctx);
 if(member.role==="student"){
  const [wallet,plan,results,themes,teachers]=await Promise.all([
   loadCredits(db,[member.user_id]),
   db.from("partner_plans").select("name,essay_credits,monitoring_credits,active").eq("institution_id",institution.id).eq("id",member.plan_id).single(),
   loadResults(db,[member.user_id],true),
   db.from("partner_themes").select("id,title,description,due_date,kind").eq("institution_id",institution.id).eq("active",true).or("class_id.is.null,class_id.eq."+member.class_id).order("created_at",{ascending:false}).limit(5),
   db.from("partner_class_teachers").select("teacher_id").eq("institution_id",institution.id).eq("class_id",member.class_id)
  ]);
  if([plan,themes,teachers].some(r=>r.error))throw Error("Falha ao carregar seu painel.");
  const teacherIds=(teachers.data||[]).map(t=>t.teacher_id);
  const {data:staff}=teacherIds.length?await db.from("partner_members").select("profiles!partner_members_user_id_fkey(full_name)").eq("institution_id",institution.id).eq("active",true).eq("role","teacher").in("user_id",teacherIds):{data:[]};
  const last=summarize(results.results).latest.get(member.user_id);
  const canStudy=!!classes[0]?.active&&!!plan.data?.active;
  return <Portal institution={institution}><div className="flex flex-wrap items-center gap-2"><span className="rounded-full border border-[var(--rsa-line)] px-3 py-1 text-xs">{classes[0]?.name||"Turma"}</span><span className="rounded-full border border-[var(--rsa-line)] px-3 py-1 text-xs">{plan.data?.name||"Plano institucional"}</span><span className="text-sm opacity-70">{(staff||[]).map(t=>(Array.isArray(t.profiles)?t.profiles[0]:t.profiles)?.full_name).filter(Boolean).join(" · ")||"Professor a definir"}</span></div>
  {!canStudy&&<p className="rounded-lg border border-amber-300 p-3 text-sm">Sua turma ou plano está temporariamente inativo. Consulte a coordenação.</p>}
  <div className="grid gap-3 sm:grid-cols-3"><Metric label="Correções disponíveis" value={wallet.essays.reduce((s,r)=>s+r.amount_delta,0)}/><Metric label="Monitorias disponíveis" value={wallet.monitoring.reduce((s,r)=>s+r.amount_delta,0)}/><Metric label="Última nota" value={last?last.score+"/"+last.maximum:"—"}/></div>
  {canStudy&&<div className="grid gap-3 sm:grid-cols-2"><Link href="/parceria/redacoes" className={card+" flex items-center gap-3 hover:border-[#174638]"}><PenLine size={26}/><div><strong>Minhas redações</strong><p className="text-sm opacity-70">Enviar texto e consultar correções</p></div></Link><Link href="/parceria/monitoria" className={card+" flex items-center gap-3 hover:border-[#174638]"}><Video size={26}/><div><strong>Monitoria de redação</strong><p className="text-sm opacity-70">Agendar e acompanhar encontros</p></div></Link></div>}
  <section className={card}><h2 className="mb-3 text-lg font-semibold">Temas da instituição</h2>{!themes.data?.length&&<p className="text-sm opacity-70">Ainda não há temas publicados.</p>}{(themes.data||[]).map(t=><details key={t.id} className="border-b border-[var(--rsa-line)] py-3"><summary className="cursor-pointer font-medium">{t.kind==="simulation"?"Simulado · ":""}{t.title} {t.due_date&&<span className="text-xs opacity-70"> · Até {t.due_date.split("-").reverse().join("/")}</span>}</summary><p className="mt-2 whitespace-pre-wrap text-sm opacity-80">{t.description}</p>{canStudy&&<Link className="mt-3 inline-block text-sm font-semibold text-[var(--rsa-link)]" href={"/parceria/redacoes?theme="+t.id}>Enviar redação deste tema →</Link>}</details>)}</section>
  <section className={card}><div className="flex flex-wrap justify-between gap-2"><h2 className="text-lg font-semibold">Meu desempenho</h2><Link href="/parceria/creditos" className="text-sm font-semibold text-[var(--rsa-link)]">Ver extrato de créditos →</Link></div><History results={results.results} student/></section>
  </Portal>;
 }
 const students=await getScopedStudents(ctx);const {results,submissions}=await loadResults(db,students.map(s=>s.user_id),institution.share_feedback);
 const stats=summarize(results);
 const {data:themes,error:themeError}=await db.from("partner_themes").select("id,class_id,title,kind,due_date").eq("institution_id",institution.id).eq("active",true).order("created_at",{ascending:false}).limit(30);
 if(themeError)throw Error("Não foi possível consultar os temas.");
 const visibleThemes=(themes||[]).filter(t=>!t.class_id||classes.some(c=>c.id===t.class_id&&c.active));
 return <Portal institution={institution}><div className="grid grid-cols-2 gap-3 lg:grid-cols-4"><Metric label="Alunos ativos" value={students.length}/><Metric label="Turmas" value={classes.filter(c=>c.active).length}/><Metric label="Redações enviadas" value={submissions.length}/><Metric label="Última nota média" value={stats.average===null?"—":stats.average.toFixed(1)+"%"} detail={stats.latest.size+" alunos avaliados"}/></div>
 <div className="grid gap-4 lg:grid-cols-2"><section className={card}><h2 className="text-lg font-bold">Competências</h2><p className="mb-4 text-xs opacity-70">Percentual médio da última correção de cada aluno, por competência comparável.</p>{!stats.competencies.length&&<p className="text-sm opacity-70">Aguardando devolutivas.</p>}{stats.competencies.map(c=><div className="mt-3" key={c.title}><div className="flex justify-between gap-2 text-sm"><span>{c.title}</span><strong>{c.average.toFixed(0)}%</strong></div><div className="mt-1 h-2 overflow-hidden rounded-full bg-[var(--rsa-line)]"><div className="h-full rounded-full" style={{width:c.average+"%",background:institution.accent}}/></div><p className="text-xs opacity-60">{c.count} aluno(s)</p></div>)}</section>
 <section className={card}><h2 className="text-lg font-bold">Acompanhamento pedagógico</h2><div className="mt-4 space-y-4"><Metric label="Evolução média individual" value={stats.evolution===null?"—":(stats.evolution>=0?"+":"")+stats.evolution.toFixed(1)+" p.p."} detail="Primeira vs. última nota percentual; alunos com duas ou mais avaliações"/><div><p className="text-sm opacity-70">Alunos sem nota publicada</p><strong className="text-2xl">{students.length-stats.latest.size}</strong></div>{stats.competencies[0]&&<div className="rounded-xl border border-[var(--rsa-line)] p-3 text-sm">Priorize <strong>{stats.competencies[0].title}</strong>, a competência com menor média observada.</div>}</div></section></div>
 <section className={card}><h2 className="mb-3 text-lg font-semibold">Temas e simulados · entregas</h2>{!visibleThemes.length&&<p className="text-sm opacity-70">Nenhuma atividade publicada.</p>}{visibleThemes.map(t=>{const expected=students.filter(s=>!t.class_id||s.class_id===t.class_id);const expectedIds=new Set(expected.map(s=>s.user_id));const delivered=new Set(submissions.filter(e=>e.partner_theme_id===t.id&&expectedIds.has(e.student_id)).map(e=>e.student_id));return <div key={t.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--rsa-line)] py-3 text-sm"><div><strong>{t.title}</strong><p className="text-xs opacity-70">{t.kind==="simulation"?"Simulado":"Tema"} · {classes.find(c=>c.id===t.class_id)?.name||"Todas as turmas"}</p></div><span className="tabular-nums">{delivered.size}/{expected.length} entregas</span></div>})}</section>
 <div className="flex flex-wrap gap-3"><Link href="/parceria/alunos" className={action}><Users size={17} className="mr-2"/> Consultar alunos e turmas</Link><Link href="/parceria/desempenho" className="rounded-xl border border-[var(--rsa-line)] px-4 py-3 text-sm font-semibold"><FileChartColumn size={17} className="mr-2 inline"/> Desempenho e relatórios</Link></div>
 {member.role==="manager"&&institution.allow_partner_themes&&<Link href="/parceria/temas" className={action}>Gerenciar temas institucionais</Link>}
 </Portal>;
}
