import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { resubmitReturnedEssay } from "../actions";

export default async function StudentEssayResultPage({params,searchParams}:{params:Promise<{essayId:string}>;searchParams:Promise<{resent?:string}>}) {
  const {essayId}=await params;
  const supabase=await createSupabaseServerClient();
  const {data:{user}}=await supabase.auth.getUser();
  if(!user) redirect("/login");
  const {data:profile}=await supabase.from("profiles").select("full_name,role").eq("id",user.id).single();
  if(profile?.role!=="student") redirect("/");
  const {data:essay,error}=await supabase.from("essays")
    .select("id,title,status,submission_text,storage_path,submitted_at,created_at,course_id")
    .eq("id",essayId).eq("student_id",user.id).single();
  if(error||!essay) notFound();
  const [{data:correction},{data:correctors},queryParams]=await Promise.all([
    supabase.from("essay_corrections").select("id,status,score,general_feedback,criterion_scores,c1_score,c2_score,c3_score,c4_score,c5_score,correction_storage_path,completed_at,corrector_id,created_at").eq("essay_id",essayId).order("created_at",{ascending:false}).limit(1).maybeSingle(),
    supabase.from("corrector_profiles").select("profile_id,profiles!corrector_profiles_profile_id_fkey(full_name)").eq("is_available",true),
    searchParams
  ]);
  let correctedFileUrl:string|null=null;
  if(correction?.correction_storage_path&&correction.status==="completed"){
    const {data}=await supabase.storage.from("essay-corrections").createSignedUrl(correction.correction_storage_path,3600);
    correctedFileUrl=data?.signedUrl||null;
  }
  const statusLabels:Record<string,string>={draft:"Rascunho",submitted:"Enviada",assigned:"Aguardando correção",in_review:"Em correção",returned:"Correção disponível",cancelled:"Cancelada"};
  const completed=correction?.status==="completed";
  return <main className="min-h-screen bg-[#f5f6f1] text-[#20382d]"><header className="border-b border-[#e1e7df] bg-white"><div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5"><Link href="/student/redacoes" className="text-sm font-semibold text-[#477763]">← Minhas redações</Link><span className="text-sm text-[#68756d]">{profile.full_name||"Estudante"}</span></div></header>
    <div className="mx-auto max-w-5xl px-6 py-9">{queryParams.resent==="1"?<p role="status" className="mb-5 rounded-xl bg-green-50 p-4 text-sm text-green-800">Redação atualizada e reenviada. Um novo crédito foi utilizado.</p>:null}<p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#668173]">Acompanhamento</p><div className="mt-2 flex flex-wrap items-center justify-between gap-3"><h1 className="text-3xl font-semibold text-[#173f33]">{essay.title}</h1><span className="rounded-full bg-[#e8efe8] px-3 py-1.5 text-xs font-semibold text-[#477763]">{statusLabels[essay.status]||essay.status}</span></div>
      <section className="mt-7 rounded-2xl border border-[#e1e7df] bg-white p-6"><h2 className="font-semibold text-[#174638]">Sua redação</h2>{essay.submission_text?<p className="mt-4 whitespace-pre-wrap text-sm leading-7 text-[#34483d]">{essay.submission_text}</p>:essay.storage_path?<p className="mt-3 text-sm text-[#68756d]">Você enviou um arquivo para correção.</p>:<p className="mt-3 text-sm text-[#68756d]">Nenhum texto disponível.</p>}</section>
      {completed&&correction?<section className="mt-7 space-y-5"><div className="rounded-2xl border border-[#cbdccf] bg-white p-6"><p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#668173]">Resultado da correção</p><div className="mt-2 flex flex-wrap items-end justify-between gap-3"><h2 className="text-2xl font-semibold text-[#174638]">Sua redação foi corrigida!</h2>{correction.score!==null?<div className="text-right"><p className="text-xs text-[#68756d]">Nota</p><p className="text-4xl font-semibold tabular-nums text-[#174638]">{Number(correction.score).toLocaleString("pt-BR")}</p></div>:null}</div>
          <div className="mt-6 border-t border-[#e7ece6] pt-5"><h3 className="font-semibold text-[#174638]">Notas por competência</h3><div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">{(["c1_score","c2_score","c3_score","c4_score","c5_score"] as const).map((key,index)=><div key={key} className="rounded-xl bg-[#f2f6f1] p-3"><p className="text-xs text-[#68756d]">C{index+1}</p><p className="mt-1 text-xl font-bold text-[#174638]">{correction[key]===null||correction[key]===undefined?"—":Number(correction[key]).toLocaleString("pt-BR")}</p></div>)}</div></div>
          {correction.general_feedback?<div className="mt-6 border-t border-[#e7ece6] pt-5"><h3 className="font-semibold text-[#174638]">Parecer do corretor</h3><p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-[#34483d]">{correction.general_feedback}</p></div>:null}
          {correctedFileUrl?<div className="mt-6 rounded-xl bg-[#f2f6f1] p-4"><h3 className="text-sm font-semibold text-[#174638]">Arquivo corrigido</h3><a href={correctedFileUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-2 text-sm font-semibold text-[#477763] underline">Abrir ou baixar correção</a><p className="mt-1 text-xs text-[#7b887f]">Link privado temporário, válido por uma hora.</p></div>:null}
        </div></section>:<section className="mt-7 rounded-2xl border border-dashed border-[#cbd8cd] bg-white p-6"><h2 className="font-semibold text-[#174638]">Correção em andamento</h2><p className="mt-2 text-sm leading-6 text-[#68756d]">{essay.status==="draft"?"Esta redação ainda está como rascunho.":essay.status==="in_review"?"O corretor está trabalhando na sua redação.":essay.status==="assigned"||essay.status==="submitted"?"Sua redação foi encaminhada e aguarda a correção.":"O resultado aparecerá aqui quando estiver disponível."}</p></section>}
      {essay.status==="returned"?<section className="mt-7 rounded-2xl border border-[#cbd8cd] bg-white p-6"><h2 className="text-xl font-semibold text-[#174638]">Reenviar redação</h2><p className="mt-2 text-sm leading-6 text-[#68756d]">Faça os ajustes solicitados e escolha um corretor disponível. O reenvio consome um novo crédito.</p><form action={resubmitReturnedEssay} className="mt-5 space-y-4"><input type="hidden" name="essay_id" value={essay.id}/><label className="block text-sm font-medium text-[#34483d]">Texto atualizado<textarea name="submission_text" required rows={12} maxLength={50000} defaultValue={essay.submission_text||""} className="mt-2 w-full rounded-xl border border-[#dce4dc] px-4 py-3 text-sm leading-6"/></label><label className="block text-sm font-medium text-[#34483d]">Escolha o corretor<select name="corrector_id" required defaultValue="" className="mt-2 w-full rounded-xl border border-[#dce4dc] bg-white px-4 py-3 text-sm"><option value="" disabled>Selecione</option>{(correctors||[]).map((item:any)=><option key={item.profile_id} value={item.profile_id}>{item.profiles?.full_name||"Corretor"}</option>)}</select></label><button className="rounded-xl bg-[#174638] px-5 py-3 text-sm font-semibold text-white">Reenviar para correção</button></form></section>:null}
      <p className="mt-5 text-xs text-[#7b887f]">Enviada em {new Date(essay.submitted_at||essay.created_at).toLocaleString("pt-BR",{timeZone:"America/Recife"})}</p>
    </div>
  </main>;
}
