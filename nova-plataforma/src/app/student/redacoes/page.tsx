import EssayStreakCard from "@/components/essay-streak-card";
import type {EssayStreak} from "@/lib/essay-streak";
import { getRequestRoleProfile } from "@/lib/workspace-context";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";
import { randomUUID } from "crypto";
import EssaySubmitForm from "./essay-submit-form";
import EssayThemeFields,{type WeeklyEssayTopic,type EssayCourse,type WeeklyTopicMaterials} from "./essay-theme-fields";

export default async function StudentEssaysPage({searchParams}:{searchParams:Promise<{submitted?:string}>}) {
  const supabase=await createSupabaseServerClient();
  const user=await getRequestUser();
  if(!user) redirect("/login");
  const profile=await getRequestRoleProfile(user.id);
  if(profile?.role!=="student") redirect("/");
  const now=new Date().toISOString();
  const [{data:enrollmentRows},{data:topicRows,error:topicsError},{data:creditRows},{data:materialRows,error:materialError},{data:rubrics},{data:essayStreak}] = await Promise.all([
    supabase.from("course_enrollments").select("course_id,courses(id,title)").eq("student_id",user.id).eq("status","active").lte("starts_at",now).or(`ends_at.is.null,ends_at.gt.${now}`),
    supabase.rpc("list_student_weekly_essay_topics"),
    supabase.from("essay_credit_transactions").select("amount_delta").eq("student_id",user.id),
    supabase.rpc("list_student_weekly_essay_topic_materials"),
    supabase.from("essay_rubrics").select("id,title,max_score").eq("is_active",true).order("title"),
    supabase.rpc("my_essay_streak")
  ]);
  const courses=(enrollmentRows||[]) as unknown as EssayCourse[];
  const materials=new Map<string,WeeklyTopicMaterials>(((materialRows||[]) as WeeklyTopicMaterials[]).map(m=>[m.topic_id,m]));
  const topics=((topicRows||[]) as WeeklyEssayTopic[]).map(t=>({...t,materials:materials.get(t.id)}));
  const balance=(creditRows||[]).reduce((sum,row)=>sum+Number(row.amount_delta||0),0);
  const params=await searchParams;
  const requestId=randomUUID();
  return <main className="min-h-screen bg-[#f5f6f1] text-[#20382d]"><header className="border-b border-[#e1e7df] bg-white"><div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5"><Link href="/student" className="text-sm font-semibold text-[#477763]">← Área do aluno</Link><span className="text-sm text-[#68756d]">{profile.full_name||"Estudante"}</span></div></header>
    <div className="mx-auto max-w-6xl px-6 py-9"><div data-rsa-page-title="cluster"><p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#668173]">Produção textual</p><h1 className="mt-2 text-3xl font-semibold text-[#173f33]">Minhas redações</h1><p className="mt-2 text-sm text-[#68756d]">Envie seu texto e acompanhe a correção pelo Histórico.</p></div>
      {params.submitted==="1"?<p role="status" className="mt-5 rounded-xl bg-green-50 p-4 text-sm text-green-800">Redação enviada à fila geral de correção. Um crédito foi utilizado.</p>:null}
      <div className="mt-4"><EssayStreakCard data={essayStreak as EssayStreak|null}/></div>
      <p className="mt-4 text-sm">Cada envio utiliza um crédito de correção. <Link href="/student/planos-creditos" className="underline">Consultar planos e créditos</Link>.</p>
      <div className="mt-4 flex flex-wrap items-center gap-3"><Link href="/student/redacoes/temas" className="rounded-lg border border-[#477763]/30 px-4 py-2 text-sm font-semibold text-[#477763] hover:bg-[#20d6a0]/10">Banco de temas e PDFs →</Link><Link href="/student/historico#redacoes" className="rounded-lg border border-[#477763]/30 px-4 py-2 text-sm font-semibold text-[#477763]">Histórico de correções e monitorias</Link>{materialError&&<span className="text-xs text-amber-700">Não foi possível carregar os PDFs dos temas. Consulte o banco de temas.</span>}</div>
      <section className="mt-8 rounded-2xl border border-[#e1e7df] bg-white p-6 sm:p-8"><h2 className="text-xl font-semibold text-[#174638]">Enviar nova redação</h2>
        <EssaySubmitForm key={requestId} requestId={requestId}>
          <EssayThemeFields topics={topics} courses={courses} topicsError={!!topicsError}/>
          {rubrics?.length?<label className="block text-sm font-medium">Modelo de correção (opcional)<select name="preferred_rubric_id" className="mt-2 w-full rounded-xl border border-[var(--rsa-line)] bg-[var(--rsa-surface)] px-4 py-3 text-sm"><option value="">Deixar o corretor selecionar</option>{rubrics.map(r=><option key={r.id} value={r.id}>{r.title} · até {Number(r.max_score).toLocaleString("pt-BR")} pontos</option>)}</select></label>:null}
          <label className="block text-sm font-medium text-[#34483d]">Texto da redação<textarea name="submission_text" rows={12} maxLength={50000} placeholder="Digite ou cole sua redação aqui. Você também pode enviar um arquivo abaixo." className="mt-2 w-full rounded-xl border border-[#dce4dc] px-4 py-3 text-sm leading-6"/></label>
          <label className="block text-sm font-medium text-[#34483d]">Ou anexar arquivo (PDF, JPG ou PNG — até 25 MB)<input name="essay_file" type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" className="mt-2 block w-full rounded-xl border border-[#dce4dc] bg-white px-4 py-3 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-[#edf2ec] file:px-3 file:py-2 file:text-xs file:font-semibold file:text-[#174638]"/></label>
          <p className="rounded-xl bg-[#f5f7f3] p-4 text-xs leading-5 text-[#68756d]">Ao enviar, 1 crédito será debitado. Sua redação entra na fila geral e será assumida por um corretor disponível.</p>
        </EssaySubmitForm>
      </section>
    </div>
  </main>;
}
