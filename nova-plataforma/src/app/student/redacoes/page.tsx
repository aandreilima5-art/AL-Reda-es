import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { submitEssay } from "./actions";

type Corrector={profile_id:string;bio:string|null;profiles:{full_name:string|null}|null;corrector_specialty_links:{corrector_specialties:{name:string}|null}[]};
type Course={course_id:string;courses:{id:string;title:string}|null};
type Prompt={id:string;title:string;course_id:string|null};

export default async function StudentEssaysPage({searchParams}:{searchParams:Promise<{submitted?:string}>}) {
  const supabase=await createSupabaseServerClient();
  const {data:{user}}=await supabase.auth.getUser();
  if(!user) redirect("/login");
  const {data:profile}=await supabase.from("profiles").select("full_name,role").eq("id",user.id).single();
  if(profile?.role!=="student") redirect("/");
  const now=new Date().toISOString();
  const [{data:enrollmentRows},{data:correctorRows,error:correctorError},{data:promptRows},{data:essayRows},{data:creditRows},{data:creditHistory}] = await Promise.all([
    supabase.from("course_enrollments").select("course_id,courses(id,title)").eq("student_id",user.id).eq("status","active").lte("starts_at",now).or(`ends_at.is.null,ends_at.gt.${now}`),
    supabase.from("corrector_profiles").select("profile_id,bio,profiles!corrector_profiles_profile_id_fkey(full_name),corrector_specialty_links(corrector_specialties(name))").eq("is_available",true),
    supabase.from("essay_prompts").select("id,title,course_id").eq("status","published").order("created_at",{ascending:false}),
    supabase.from("essays").select("id,title,status,created_at,submitted_at,course_id").eq("student_id",user.id).order("created_at",{ascending:false}).limit(20),
    supabase.from("essay_credit_transactions").select("amount_delta").eq("student_id",user.id),
    supabase.from("essay_credit_transactions").select("id,transaction_type,amount_delta,description,created_at").eq("student_id",user.id).order("created_at",{ascending:false}).limit(20)
  ]);
  const courses=(enrollmentRows||[]) as unknown as Course[];
  const correctors=(correctorRows||[]) as unknown as Corrector[];
  const prompts=(promptRows||[]) as Prompt[];
  const balance=(creditRows||[]).reduce((sum,row)=>sum+Number(row.amount_delta||0),0);
  const params=await searchParams;
  return <main className="min-h-screen bg-[#f5f6f1] text-[#20382d]"><header className="border-b border-[#e1e7df] bg-white"><div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5"><Link href="/student" className="text-sm font-semibold text-[#477763]">← Área do aluno</Link><span className="text-sm text-[#68756d]">{profile.full_name||"Estudante"}</span></div></header>
    <div className="mx-auto max-w-6xl px-6 py-9"><p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#668173]">Produção textual</p><h1 className="mt-2 text-3xl font-semibold text-[#173f33]">Minhas redações</h1><p className="mt-2 text-sm text-[#68756d]">Envie seu texto, escolha um corretor e acompanhe o processo de correção.</p>
      {params.submitted==="1"?<p role="status" className="mt-5 rounded-xl bg-green-50 p-4 text-sm text-green-800">Redação enviada e encaminhada ao corretor. Um crédito foi utilizado.</p>:null}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#e1e7df] bg-white p-5"><div><p className="text-sm text-[#68756d]">Saldo de créditos</p><p className="mt-1 text-2xl font-semibold text-[#174638]">{balance}</p></div><span className="text-xs text-[#7b887f]">Cada envio consome 1 crédito; reenvios após devolução também.</span></div>
      <section className="mt-6 rounded-2xl border border-[#e1e7df] bg-white p-6"><h2 className="text-lg font-semibold text-[#174638]">Extrato de créditos</h2>{!creditHistory?.length?<p className="mt-3 text-sm text-[#68756d]">Nenhuma movimentação registrada.</p>:<div className="mt-3 divide-y divide-[#e8ece6]">{creditHistory.map(item=><div key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p className="text-sm text-[#34483d]">{item.description}</p><p className="mt-1 text-xs text-[#879187]">{new Date(item.created_at).toLocaleString("pt-BR",{timeZone:"America/Recife"})} · {item.transaction_type}</p></div><span className={item.amount_delta>0?"text-sm font-semibold text-green-700":"text-sm font-semibold text-red-700"}>{item.amount_delta>0?"+":""}{item.amount_delta}</span></div>)}</div>}</section>
      <section className="mt-8 rounded-2xl border border-[#e1e7df] bg-white p-6 sm:p-8"><h2 className="text-xl font-semibold text-[#174638]">Enviar nova redação</h2>
        {correctorError?<p className="mt-4 rounded-xl bg-amber-50 p-4 text-sm text-amber-800">Não foi possível carregar a lista de corretores. Tente novamente mais tarde.</p>:correctors.length===0?<p className="mt-4 rounded-xl bg-amber-50 p-4 text-sm text-amber-800">Não há corretores disponíveis no momento.</p>:<form action={submitEssay} className="mt-6 space-y-5">
          <label className="block text-sm font-medium text-[#34483d]">Título da redação<input name="title" required minLength={3} maxLength={160} placeholder="Ex.: Os desafios da educação no Brasil" className="mt-2 w-full rounded-xl border border-[#dce4dc] px-4 py-3 text-sm"/></label>
          <div className="grid gap-5 sm:grid-cols-2">
            <label className="block text-sm font-medium text-[#34483d]">Vincular a um curso (opcional)<select name="course_id" defaultValue="" className="mt-2 w-full rounded-xl border border-[#dce4dc] bg-white px-4 py-3 text-sm"><option value="">Redação avulsa</option>{courses.filter(c=>c.courses).map(c=><option key={c.course_id} value={c.course_id}>{c.courses!.title}</option>)}</select></label>
            <label className="block text-sm font-medium text-[#34483d]">Tema proposto (opcional)<select name="prompt_id" defaultValue="" className="mt-2 w-full rounded-xl border border-[#dce4dc] bg-white px-4 py-3 text-sm"><option value="">Tema livre</option>{prompts.map(p=><option key={p.id} value={p.id}>{p.title}</option>)}</select><span className="mt-1 block text-xs font-normal text-[#7b887f]">Temas vinculados a cursos exigem matrícula ativa no curso correspondente.</span></label>
          </div>
          <label className="block text-sm font-medium text-[#34483d]">Texto da redação<textarea name="submission_text" rows={12} maxLength={50000} placeholder="Digite ou cole sua redação aqui. Você também pode enviar um arquivo abaixo." className="mt-2 w-full rounded-xl border border-[#dce4dc] px-4 py-3 text-sm leading-6"/></label>
          <label className="block text-sm font-medium text-[#34483d]">Ou anexar arquivo (PDF, JPG ou PNG — até 25 MB)<input name="essay_file" type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" className="mt-2 block w-full rounded-xl border border-[#dce4dc] bg-white px-4 py-3 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-[#edf2ec] file:px-3 file:py-2 file:text-xs file:font-semibold file:text-[#174638]"/></label>
          <div><h3 className="font-semibold text-[#174638]">Escolha seu corretor</h3><p className="mt-1 text-xs text-[#7b887f]">A disponibilidade e as especialidades aparecem abaixo.</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">{correctors.map(c=><label key={c.profile_id} className="flex cursor-pointer gap-3 rounded-xl border border-[#dce4dc] p-4 has-[:checked]:border-[#477763] has-[:checked]:bg-[#f1f6f0]"><input type="radio" name="corrector_id" value={c.profile_id} required className="mt-1 accent-[#174638]"/><span><span className="block text-sm font-semibold text-[#174638]">{c.profiles?.full_name||"Corretor"}</span><span className="mt-1 block text-xs text-[#68756d]">{c.corrector_specialty_links.map(x=>x.corrector_specialties?.name).filter(Boolean).join(" · ")||"Especialidade não informada"}</span>{c.bio?<span className="mt-2 block text-xs leading-5 text-[#7b887f]">{c.bio}</span>:null}</span></label>)}</div>
          </div>
          <p className="rounded-xl bg-[#f5f7f3] p-4 text-xs leading-5 text-[#68756d]">Ao enviar, 1 crédito será debitado automaticamente. O envio e a atribuição ao corretor acontecem juntos: se não houver crédito ou o corretor ficar indisponível, a operação não será concluída.</p>
          <button className="rounded-xl bg-[#174638] px-6 py-3 text-sm font-semibold text-white hover:bg-[#205b49]">Enviar para correção</button>
        </form>}
      </section>
      <section className="mt-9"><h2 className="text-xl font-semibold text-[#174638]">Histórico recente</h2>{!essayRows?.length?<p className="mt-4 rounded-xl border border-dashed border-[#cbd8cd] bg-white p-7 text-sm text-[#68756d]">Você ainda não enviou redações.</p>:<div className="mt-4 space-y-2">{essayRows.map(e=><article key={e.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e1e7df] bg-white p-4"><div><Link href={`/student/redacoes/${e.id}`} className="text-sm font-semibold text-[#174638] underline decoration-[#cbd8cd] underline-offset-4">{e.title}</Link><p className="mt-1 text-xs text-[#7b887f]">{new Date(e.created_at).toLocaleDateString("pt-BR",{timeZone:"America/Recife"})}</p></div><span className="rounded-full bg-[#edf2ec] px-3 py-1 text-xs font-semibold text-[#477763]">{({draft:"Rascunho",submitted:"Enviada",assigned:"Aguardando correção",in_review:"Em correção",returned:"Devolvida",cancelled:"Cancelada"} as Record<string,string>)[e.status]||e.status}</span></article>)}</div>}</section>
    </div>
  </main>;
}
