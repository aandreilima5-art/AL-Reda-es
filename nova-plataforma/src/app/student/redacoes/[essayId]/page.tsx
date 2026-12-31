import {getPartnerMember} from "@/lib/partnerships/server";
import { getRequestRoleProfile } from "@/lib/workspace-context";
import Link from "next/link";
import type {CSSProperties} from "react";
import EssayThemeDownloads from "@/components/essay-theme-downloads";
import { notFound, redirect } from "next/navigation";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";
import { resubmitReturnedEssay } from "../actions";
import EssayDigitalResult from "@/components/essay-correction/digital-result";
import {readDigitalFeedback,type DocumentSource} from "@/lib/digital-essay";

export default async function StudentEssayResultPage({params,searchParams}:{params:Promise<{essayId:string}>;searchParams:Promise<{resent?:string}>}) {
  const {essayId}=await params;
  const supabase=await createSupabaseServerClient();
  const user=await getRequestUser();
  if(!user) redirect("/login");
  const profile=await getRequestRoleProfile(user.id);
  if(profile?.role!=="student") redirect("/");
  const partner=await getPartnerMember(user.id);
  const base=partner?"/parceria/redacoes":"/student/redacoes";
  const {data:essay,error}=await supabase.from("essays")
    .select("id,title,status,submission_text,storage_path,submitted_at,created_at,course_id,essay_prompts(id,title,statement,support_pdf_name,answer_sheet_pdf_name)")
    .eq("id",essayId).eq("student_id",user.id).single();
  if(error||!essay) notFound();
  if(essay.status==="cancelled")return <main className="mx-auto max-w-2xl space-y-4 p-6 text-[var(--rsa-text)]"><Link href={partner?base:"/student/historico"} className="text-sm font-semibold text-[var(--rsa-link)]">← Voltar ao histórico</Link><div data-rsa-page-title="cluster"><h1 className="text-2xl font-semibold">Envio cancelado</h1><p>Esta redação foi retirada da fila de correção. Consulte Planos e créditos para conferir o estorno registrado.</p></div><Link href={partner?"/parceria":"/student/planos-creditos"} className="text-sm font-semibold text-[var(--rsa-link)] underline">Consultar créditos</Link></main>;
  const prompt=Array.isArray(essay.essay_prompts)?essay.essay_prompts[0]:essay.essay_prompts;
  const [{data:correction},queryParams]=await Promise.all([
    supabase.from("essay_corrections").select("id,status,score,general_feedback,criterion_scores,rubric_snapshot,c1_score,c2_score,c3_score,c4_score,c5_score,correction_storage_path,completed_at,corrector_id,created_at,digital_feedback,audio_storage_path").eq("essay_id",essayId).order("created_at",{ascending:false}).limit(1).maybeSingle(),
    searchParams
  ]);
  let correctedFileUrl:string|null=null;
  if(correction?.correction_storage_path&&correction.status==="completed"){
    const {data}=await supabase.storage.from("essay-corrections").createSignedUrl(correction.correction_storage_path,3600);
    correctedFileUrl=data?.signedUrl||null;
  }
  const statusLabels:Record<string,string>={draft:"Rascunho",submitted:"Na fila de correção",assigned:"Aguardando correção",in_review:"Em correção",returned:"Correção disponível",cancelled:"Cancelada"};
  const completed=essay.status==="returned"&&correction?.status==="completed";
  const digital=completed?readDigitalFeedback(correction?.digital_feedback):null;
  const [{data:originalDigital},{data:audio}]=await Promise.all([
    digital?.source.kind==="file"?supabase.storage.from("essay-submissions").createSignedUrl(digital.source.path,3600):Promise.resolve({data:null}),
    completed&&correction?.audio_storage_path?supabase.storage.from("essay-correction-audio").createSignedUrl(correction.audio_storage_path,3600):Promise.resolve({data:null})
  ]);
  const digitalSource:DocumentSource|null=digital?.source.kind==="text"?{kind:"text",text:digital.source.text}:digital?.source.kind==="file"&&originalDigital?.signedUrl?{kind:"file",url:originalDigital.signedUrl}:null;
  return <main className="min-h-screen bg-[#f5f6f1] text-[#20382d]"><header className="border-b border-[#e1e7df] bg-white"><div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5"><Link href={base} className="text-sm font-semibold text-[#477763]">← Minhas redações</Link><span className="text-sm text-[#68756d]">{profile.full_name||"Estudante"}</span></div></header>
    <div className="mx-auto max-w-5xl px-6 py-9">{queryParams.resent==="1"?<p role="status" className="mb-5 rounded-xl bg-green-50 p-4 text-sm text-green-800">Redação atualizada e reenviada. Um novo crédito foi utilizado.</p>:null}<p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#668173]">Acompanhamento</p><div data-rsa-page-title="group" className="mt-2 flex flex-wrap items-center justify-between gap-3"><h1 className="text-3xl font-semibold text-[#173f33]">{essay.title}</h1><span className="rounded-full bg-[#e8efe8] px-3 py-1.5 text-xs font-semibold text-[#477763]">{statusLabels[essay.status]||essay.status}</span></div>
      {prompt&&<details className="mt-5 rounded-xl border border-[#dce4dc] bg-white p-4"><summary className="cursor-pointer text-sm font-semibold text-[#174638]">Tema escolhido: {prompt.title}</summary><p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-[#34483d]">{prompt.statement}</p><EssayThemeDownloads themeId={prompt.id} supportName={prompt.support_pdf_name} sheetName={prompt.answer_sheet_pdf_name}/></details>}
      {!digital&&<section className="mt-7 rounded-2xl border border-[#e1e7df] bg-white p-6"><h2 className="font-semibold text-[#174638]">Sua redação</h2>{essay.submission_text?<p className="mt-4 whitespace-pre-wrap text-sm leading-7 text-[#34483d]">{essay.submission_text}</p>:essay.storage_path?<p className="mt-3 text-sm text-[#68756d]">Você enviou um arquivo para correção.</p>:<p className="mt-3 text-sm text-[#68756d]">Nenhum texto disponível.</p>}</section>}
      {completed&&correction?<section className="mt-7 space-y-5"><div className="rounded-2xl border border-[#cbdccf] bg-white p-6"><p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#668173]">Resultado da correção</p><div className="mt-2 flex flex-wrap items-end justify-between gap-3"><h2 className="text-2xl font-semibold text-[#174638]">Sua redação foi corrigida!</h2>{correction.score!==null?<div className="text-right"><p className="text-xs text-[#68756d]">Nota</p><p className="text-4xl font-semibold tabular-nums text-[#174638]">{Number(correction.score).toLocaleString("pt-BR")}</p></div>:null}</div>
          <div className="mt-6 border-t border-[#e7ece6] pt-5"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold text-[#174638]">{(correction as any).rubric_snapshot?.title||"Notas por competência"}</h3>{(correction as any).rubric_snapshot?.max_score?<span className="text-xs text-[#68756d]">Modelo até {Number((correction as any).rubric_snapshot.max_score).toLocaleString("pt-BR")} pontos</span>:null}</div>{Array.isArray((correction as any).criterion_scores)&&((correction as any).criterion_scores.length>0)?<div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">{(correction as any).criterion_scores.map((item:any)=><div key={item.criterion_id} className={"rounded-xl bg-[#f2f6f1] p-3 "+(digital?.colors[item.criterion_id]?"rsa-digital-criterion":"")} style={digital?.colors[item.criterion_id]?({"--criterion-color":digital.colors[item.criterion_id],borderLeft:"4px solid "+digital.colors[item.criterion_id]} as CSSProperties):undefined}><p className="text-xs text-[#68756d]">{item.title}</p><p className="mt-1 text-xl font-bold text-[#174638]">{item.score===null?"—":Number(item.score).toLocaleString("pt-BR")} <span className="text-xs font-medium text-[#68756d]">/ {Number(item.max_score).toLocaleString("pt-BR")}</span></p></div>)}</div>:<div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">{(["c1_score","c2_score","c3_score","c4_score","c5_score"] as const).map((key,index)=><div key={key} className="rounded-xl bg-[#f2f6f1] p-3"><p className="text-xs text-[#68756d]">C{index+1}</p><p className="mt-1 text-xl font-bold text-[#174638]">{correction[key]===null||correction[key]===undefined?"—":Number(correction[key]).toLocaleString("pt-BR")}</p></div>)}</div>}</div>
          {correction.general_feedback?<div className="mt-6 border-t border-[#e7ece6] pt-5"><h3 className="font-semibold text-[#174638]">Parecer do corretor</h3><p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-[#34483d]">{correction.general_feedback}</p></div>:null}
          {correctedFileUrl?<div className="mt-6 rounded-xl bg-[#f2f6f1] p-4"><h3 className="text-sm font-semibold text-[#174638]">Arquivo corrigido</h3><a href={correctedFileUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-2 text-sm font-semibold text-[#477763] underline">Abrir ou baixar correção</a><p className="mt-1 text-xs text-[#7b887f]">Link privado temporário, válido por uma hora.</p></div>:null}
        </div>{digital&&<EssayDigitalResult digital={digital} source={digitalSource} audioUrl={audio?.signedUrl||null} scores={Array.isArray(correction.criterion_scores)?correction.criterion_scores:[]}/>}</section>:<section className="mt-7 rounded-2xl border border-dashed border-[#cbd8cd] bg-white p-6"><h2 className="font-semibold text-[#174638]">Correção em andamento</h2><p className="mt-2 text-sm leading-6 text-[#68756d]">{essay.status==="draft"?"Esta redação ainda está como rascunho.":essay.status==="in_review"?"O corretor está trabalhando na sua redação.":essay.status==="submitted"?"Sua redação está na fila geral, aguardando um corretor.":essay.status==="assigned"?"Um corretor assumiu sua redação.":"O resultado aparecerá aqui quando estiver disponível."}</p></section>}
      {essay.status==="returned"?<section className="mt-7 rounded-2xl border border-[#cbd8cd] bg-white p-6"><h2 className="text-xl font-semibold text-[#174638]">Reenviar redação</h2><p className="mt-2 text-sm leading-6 text-[#68756d]">Faça os ajustes e reenvie para a fila geral. O reenvio consome um novo crédito.</p><form action={resubmitReturnedEssay} className="mt-5 space-y-4"><input type="hidden" name="essay_id" value={essay.id}/><label className="block text-sm font-medium text-[#34483d]">Texto atualizado<textarea name="submission_text" required rows={12} maxLength={50000} defaultValue={essay.submission_text||""} className="mt-2 w-full rounded-xl border border-[#dce4dc] px-4 py-3 text-sm leading-6"/></label><button className="rounded-xl bg-[#174638] px-5 py-3 text-sm font-semibold text-white">Reenviar para correção</button></form></section>:null}
      <p className="mt-5 text-xs text-[#7b887f]">Enviada em {new Date(essay.submitted_at||essay.created_at).toLocaleString("pt-BR",{timeZone:"America/Recife"})}</p>
    </div>
  </main>;
}
