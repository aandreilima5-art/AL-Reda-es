import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { saveCorrection } from "../../actions";

export default async function CorrectorEssayPage({params}:{params:Promise<{assignmentId:string}>}) {
  const {assignmentId}=await params;
  const supabase=await createSupabaseServerClient();
  const {data:{user}}=await supabase.auth.getUser();
  if(!user) redirect("/login");
  const [{data:profile},{data:correctorAccess}]=await Promise.all([
    supabase.from("profiles").select("role").eq("id",user.id).single(),
    supabase.from("corrector_profiles").select("is_enabled").eq("profile_id",user.id).maybeSingle()
  ]);
  if(!profile||!correctorAccess?.is_enabled) redirect("/");
  const [
    {data:assignment,error},
    {data:correction}
  ]=await Promise.all([
    supabase.from("essay_assignments")
      .select("id,essay_id,corrector_id,status,essays!inner(id,title,submission_text,storage_path,submitted_at,status)")
      .eq("id",assignmentId).eq("corrector_id",user.id).eq("status","active").single(),
    supabase.from("essay_corrections").select("id,status,score,general_feedback,c1_score,c2_score,c3_score,c4_score,c5_score,correction_storage_path").eq("assignment_id",assignmentId).maybeSingle()
  ]);
  if(error||!assignment) notFound();
  const essay=assignment.essays as unknown as {id:string;title:string;submission_text:string|null;storage_path:string|null;submitted_at:string|null;status:string};
  const isComplete=correction?.status==="completed";
  const [submissionFile,correctionFile]=await Promise.all([
    essay.storage_path?supabase.storage.from("essay-submissions").createSignedUrl(essay.storage_path,3600):Promise.resolve({data:null}),
    correction?.correction_storage_path?supabase.storage.from("essay-corrections").createSignedUrl(correction.correction_storage_path,3600):Promise.resolve({data:null})
  ]);
  const signedUrl=submissionFile.data?.signedUrl||null;
  const correctionFileUrl=correctionFile.data?.signedUrl||null;
  return <main className="min-h-screen bg-[#f5f6f1] text-[#20382d]"><header className="border-b border-[#e1e7df] bg-white"><div className="mx-auto max-w-6xl px-6 py-5"><Link href="/corrector" className="text-sm font-semibold text-[#477763]">← Voltar à fila</Link></div></header>
    <div className="mx-auto grid max-w-6xl gap-7 px-6 py-9 lg:grid-cols-[1.1fr_.9fr]"><section><p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#668173]">Redação recebida</p><h1 className="mt-2 text-2xl font-semibold text-[#173f33]">{essay.title}</h1><p className="mt-2 text-xs text-[#7b887f]">{essay.submitted_at?new Date(essay.submitted_at).toLocaleString("pt-BR",{timeZone:"America/Recife"}):"Data não informada"}</p>
      <article className="mt-6 min-h-72 rounded-2xl border border-[#e1e7df] bg-white p-6"><h2 className="font-semibold text-[#174638]">Texto enviado</h2>{essay.submission_text?<p className="mt-4 whitespace-pre-wrap text-sm leading-7 text-[#34483d]">{essay.submission_text}</p>:signedUrl?<a href={signedUrl} target="_blank" rel="noreferrer" className="mt-4 inline-block font-semibold text-[#477763] underline">Abrir arquivo enviado</a>:<p className="mt-4 text-sm text-amber-700">Arquivo não disponível. Verifique o armazenamento privado.</p>}</article>
    </section><section><div className="rounded-2xl border border-[#e1e7df] bg-white p-6"><h2 className="text-lg font-semibold text-[#174638]">Registrar correção</h2>{isComplete?<p className="mt-3 rounded-xl bg-green-50 p-3 text-sm text-green-800">Esta correção já foi concluída. A edição posterior não está disponível nesta primeira versão.</p>:<form action={saveCorrection} className="mt-5 space-y-4">
      <input type="hidden" name="assignment_id" value={assignmentId}/><input type="hidden" name="essay_id" value={essay.id}/>
      <label className="block text-sm font-medium text-[#34483d]">Nota (opcional)<input name="score" type="number" min="0" max="1000" step="0.01" defaultValue={correction?.score??""} className="mt-2 w-full rounded-xl border border-[#dce4dc] px-4 py-3 text-sm"/></label>
      <div className="rounded-xl border border-[#e1e7df] bg-[#f7f8f5] p-4"><h3 className="font-semibold text-[#174638]">Notas por competência (ENEM)</h3><p className="mt-1 text-xs text-[#7b887f]">Informe cada competência de 0 a 200 para alimentar os relatórios pedagógicos.</p><div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">{(["c1_score","c2_score","c3_score","c4_score","c5_score"] as const).map((key,index)=><label key={key} className="text-xs font-semibold text-[#34483d]">C{index+1}<input name={key} type="number" min="0" max="200" step="20" defaultValue={correction?.[key]??""} placeholder="0–200" className="mt-1 w-full rounded-lg border border-[#dce4dc] bg-white px-2 py-2 text-sm"/></label>)}</div></div>
      <label className="block text-sm font-medium text-[#34483d]">Parecer geral<textarea name="general_feedback" required rows={9} defaultValue={correction?.general_feedback||""} placeholder="Registre os pontos positivos, aspectos a melhorar e orientações ao estudante..." className="mt-2 w-full rounded-xl border border-[#dce4dc] px-4 py-3 text-sm leading-6"/></label>
      <label className="block text-sm font-medium text-[#34483d]">Arquivo corrigido (opcional — PDF, imagem ou documento, até 25 MB)<input name="correction_file" type="file" accept=".pdf,.jpg,.jpeg,.png,.txt,.doc,.docx,application/pdf,image/jpeg,image/png,text/plain,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document" className="mt-2 block w-full rounded-xl border border-[#dce4dc] bg-white px-4 py-3 text-sm"/></label>
      {correctionFileUrl?<p className="text-xs text-[#477763]">Já existe um arquivo anexado: <a href={correctionFileUrl} target="_blank" rel="noreferrer" className="underline">abrir arquivo</a></p>:null}
      <label className="block text-sm font-medium text-[#34483d]">Ação<select name="status" defaultValue={correction?.status==="in_progress"?"in_progress":"draft"} className="mt-2 w-full rounded-xl border border-[#dce4dc] bg-white px-4 py-3 text-sm"><option value="draft">Salvar rascunho</option><option value="in_progress">Marcar em andamento</option><option value="completed">Concluir correção</option></select></label>
      <p className="text-xs leading-5 text-[#7b887f]">Ao concluir, o sistema registra a remuneração com base na tarifa vigente. Essa remuneração fica congelada como histórico.</p>
      <button className="w-full rounded-xl bg-[#174638] px-4 py-3 text-sm font-semibold text-white">Salvar correção</button>
    </form>}</div></section></div>
  </main>;
}
