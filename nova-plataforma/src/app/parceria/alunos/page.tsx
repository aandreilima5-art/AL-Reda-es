import Link from "next/link";
import {redirect} from "next/navigation";
import {requirePartner,getScopedStudents,getScopedClasses} from "@/lib/partnerships/server";
import {loadResults,summarize} from "@/lib/partnerships/results";
import {Portal,Suspended,card,History} from "../ui";
export default async function PartnerStudents({searchParams}:{searchParams:Promise<{turma?:string;aluno?:string}>}){
 const ctx=await requirePartner();if(ctx.member.role==="student")redirect("/parceria");if(!ctx.active)return <Suspended institution={ctx.institution}/>;
 const {turma,aluno}=await searchParams;const classes=await getScopedClasses(ctx);const students=await getScopedStudents(ctx,turma);
 const selected=aluno?students.find(s=>s.user_id===aluno):null;
 const {results,submissions}=await loadResults(ctx.db,students.map(s=>s.user_id),ctx.institution.share_feedback);
 const stats=summarize(results);
 return <Portal institution={ctx.institution}><Link href="/parceria" className="text-sm text-[var(--rsa-link)]">← Visão geral</Link><h2 className="text-2xl font-bold">Alunos e turmas</h2><div className="flex flex-wrap gap-2"><Link href="/parceria/alunos" className="rounded-lg border border-[var(--rsa-line)] px-3 py-2 text-sm">Todas</Link>{classes.filter(c=>c.active).map(c=><Link key={c.id} href={"?turma="+c.id} className={"rounded-lg border border-[var(--rsa-line)] px-3 py-2 text-sm "+(turma===c.id?"bg-[#174638] text-white":"")}>{c.name}</Link>)}</div>
 {selected?<section className={card}><h3 className="text-xl font-semibold">{selected.name}</h3><p className="text-sm opacity-70">{classes.find(c=>c.id===selected.class_id)?.name}</p><p className="mt-3 text-sm">{submissions.filter(s=>s.student_id===selected.user_id).length} redações enviadas</p><History results={results.filter(r=>r.student_id===selected.user_id)}/></section>:aluno?<p className={card}>Aluno indisponível no seu escopo.</p>:null}
 <section className={card}><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-[var(--rsa-line)]"><th className="p-3">Aluno</th><th className="p-3">Turma</th><th className="p-3">Envios</th><th className="p-3">Última nota</th></tr></thead><tbody>{students.map(s=>{const last=stats.latest.get(s.user_id);return <tr key={s.user_id} className="border-b border-[var(--rsa-line)]"><td className="p-3"><Link className="font-semibold text-[var(--rsa-link)]" href={"?"+new URLSearchParams({...turma?{turma}:{},aluno:s.user_id})}>{s.name}</Link></td><td className="p-3">{classes.find(c=>c.id===s.class_id)?.name||"—"}</td><td className="p-3">{submissions.filter(e=>e.student_id===s.user_id).length}</td><td className="p-3">{last?last.score+"/"+last.maximum:"—"}</td></tr>})}</tbody></table></div>{!students.length&&<p className="py-3 text-sm opacity-70">Nenhum aluno ativo neste escopo.</p>}</section></Portal>;
}
