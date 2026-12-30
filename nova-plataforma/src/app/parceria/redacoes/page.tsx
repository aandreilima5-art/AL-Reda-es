import Link from "next/link";
import {randomUUID} from "node:crypto";
import {requirePartnerStudent,UUID} from "@/lib/partnerships/server";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {loadCredits} from "@/lib/partnerships/results";
import {Portal,card} from "../ui";
import EssaySubmitForm from "@/app/student/redacoes/essay-submit-form";
import {Field} from "@/app/admin/parcerias/ui";
export default async function PartnerEssays({searchParams}:{searchParams:Promise<{theme?:string;submitted?:string}>}){
 const ctx=await requirePartnerStudent();const {theme,submitted}=await searchParams;const supabase=await createSupabaseServerClient();
 const [essays,credits,rubrics,themes]=await Promise.all([supabase.from("essays").select("id,title,status,created_at").eq("student_id",ctx.user.id).order("created_at",{ascending:false}),loadCredits(ctx.db,[ctx.user.id]),supabase.from("essay_rubrics").select("id,title,max_score").eq("is_active",true),ctx.db.from("partner_themes").select("id,title,description").eq("institution_id",ctx.institution.id).eq("active",true).or("class_id.is.null,class_id.eq."+ctx.member.class_id).order("created_at",{ascending:false})]);
 if([essays,rubrics,themes].some(r=>r.error))throw Error("Não foi possível carregar as redações.");
 const balance=credits.essays.reduce((s,r)=>s+r.amount_delta,0);
 const selected=theme&&UUID.test(theme)?themes.data?.find(t=>t.id===theme):null;
 return <Portal institution={ctx.institution}><Link href="/parceria" className="text-sm text-[var(--rsa-link)]">← Meu painel</Link><h2 className="text-2xl font-bold">Minhas redações</h2><p className="text-sm opacity-70">{balance} créditos disponíveis · Cada envio utiliza uma correção e entra na mesma fila geral da Redações S.A.</p>
 {submitted==="1"&&<p role="status" className="rounded-lg bg-green-100 p-3 text-green-800">Redação enviada à fila de correção.</p>}
 <section className={card}><h3 className="text-lg font-semibold">Enviar uma redação</h3>{selected&&<div className="my-3 rounded-xl border border-[var(--rsa-line)] p-3"><strong>{selected.title}</strong><p className="mt-2 whitespace-pre-wrap text-sm opacity-80">{selected.description}</p></div>}
 {balance>0?<EssaySubmitForm requestId={randomUUID()}>{selected&&<input type="hidden" name="partner_theme_id" value={selected.id}/>}<Field name="title" label="Título da redação" value={selected?.title} required/><label className="block text-sm">Modelo de correção<select name="preferred_rubric_id" className="mt-2 w-full rounded-lg border border-[var(--rsa-line)] bg-[var(--rsa-surface)] p-3"><option value="">Deixar corretor selecionar</option>{rubrics.data?.map(r=><option key={r.id} value={r.id}>{r.title} · {r.max_score} pontos</option>)}</select></label><label className="block text-sm">Texto da redação<textarea name="submission_text" rows={10} maxLength={50000} className="mt-2 w-full rounded-xl border border-[var(--rsa-line)] bg-[var(--rsa-surface)] p-3"/></label><label className="block text-sm">Ou arquivo PDF, JPG ou PNG (até 25 MB)<input className="mt-2 block w-full rounded-lg border border-[var(--rsa-line)] p-3" name="essay_file" type="file" accept="application/pdf,image/jpeg,image/png"/></label></EssaySubmitForm>:<p className="mt-4 text-sm opacity-70">Não há créditos disponíveis. Procure a coordenação da sua instituição.</p>}</section>
 <section className={card}><h3 className="text-lg font-semibold">Histórico</h3>{!essays.data?.length&&<p className="mt-3 text-sm opacity-70">Nenhuma redação enviada.</p>}{essays.data?.map(e=><Link key={e.id} href={"/parceria/redacoes/"+e.id} className="flex justify-between gap-2 border-b border-[var(--rsa-line)] py-4 text-sm"><span className="font-semibold">{e.title}</span><span>{({draft:"Rascunho",submitted:"Na fila",assigned:"Atribuída",in_review:"Em correção",returned:"Corrigida",cancelled:"Cancelada"} as Record<string,string>)[e.status]||e.status} →</span></Link>)}</section>
 </Portal>;
}
