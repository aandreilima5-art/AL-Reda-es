import Link from "next/link";
import {loadAuthorizedEssaySenderNames} from "@/lib/essay-sender-names";
import {EssayCancellationControl} from "@/components/essay-cancellation-controls";
import EssayThemeDownloads from "@/components/essay-theme-downloads";
import {notFound,redirect} from "next/navigation";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";
import {readDigitalFeedback,type Rubric,type DocumentSource} from "@/lib/digital-essay";
import CorrectionWorkspace from "./correction-workspace";
import EssayDigitalResult from "@/components/essay-correction/digital-result";

type Essay = {id:string;title:string;submission_text:string|null;storage_path:string|null;submitted_at:string|null;status:string;preferred_rubric_id:string|null;essay_prompts:{id:string;title:string;statement:string;support_pdf_name:string|null;answer_sheet_pdf_name:string|null}|{id:string;title:string;statement:string;support_pdf_name:string|null;answer_sheet_pdf_name:string|null}[]|null};

export default async function CorrectorEssayPage({params}:{params:Promise<{assignmentId:string}>}){
 const {assignmentId}=await params;
 const supabase=await createSupabaseServerClient();
 const user=await getRequestUser();
 if(!user)redirect("/login");
 const [{data:profile},{data:access}]=await Promise.all([
  supabase.from("profiles").select("role").eq("id",user.id).single(),
  supabase.from("corrector_profiles").select("is_enabled").eq("profile_id",user.id).maybeSingle()
 ]);
 if(!profile||!access?.is_enabled)redirect("/");
 const [{data:assignment,error},{data:correction, error:correctionError},{data:models}]=await Promise.all([
  supabase.from("essay_assignments").select("id,essay_id,corrector_id,status,essays(id,title,submission_text,storage_path,submitted_at,status,preferred_rubric_id,essay_prompts(id,title,statement,support_pdf_name,answer_sheet_pdf_name))").eq("id",assignmentId).eq("corrector_id",user.id).in("status",["active","completed"]).single(),
  supabase.from("essay_corrections").select("id,status,score,general_feedback,rubric_id,criterion_scores,rubric_snapshot,correction_storage_path,digital_feedback,audio_storage_path").eq("assignment_id",assignmentId).maybeSingle(),
  supabase.from("essay_rubrics").select("id,title,max_score,instructions,rubric_criteria(id,title,description,max_score,sort_order)").eq("is_active",true).order("created_at",{ascending:true})
 ]);
 if(error||!assignment)notFound();
 if(correctionError)throw new Error("Não foi possível carregar a correção.");
 const essay=(assignment.essays as unknown as Essay|null)||{id:assignment.essay_id,title:"Correção concluída",submission_text:null,storage_path:null,submitted_at:null,status:"returned",preferred_rubric_id:null,essay_prompts:null};
 if(assignment.status==="active"&&!assignment.essays)notFound();
 const senderPromise=loadAuthorizedEssaySenderNames([assignment.essay_id]);
 const prompt=Array.isArray(essay.essay_prompts)?essay.essay_prompts[0]:essay.essay_prompts;
 const digital=readDigitalFeedback(correction?.digital_feedback);
 const completed=correction?.status==="completed"||assignment.status==="completed";
 const pendingPromise=!completed?supabase.from("essay_cancellation_requests").select("id").eq("essay_id",essay.id).eq("status","pending").maybeSingle():Promise.resolve({data:null});
 const sourcePath=completed&&digital?.source.kind==="file"?digital.source.path:essay.storage_path;
 const [{data:original},{data:legacy},{data:audio},senderNames,{data:pending}]=await Promise.all([
  sourcePath?supabase.storage.from("essay-submissions").createSignedUrl(sourcePath,3600):Promise.resolve({data:null}),
  correction?.correction_storage_path?supabase.storage.from("essay-corrections").createSignedUrl(correction.correction_storage_path,3600):Promise.resolve({data:null}),
  correction?.audio_storage_path?supabase.storage.from("essay-correction-audio").createSignedUrl(correction.audio_storage_path,3600):Promise.resolve({data:null}),senderPromise,pendingPromise
 ]);
 const source:DocumentSource|null=digital?.source.kind==="text"?{kind:"text",text:digital.source.text}:digital?.source.kind==="file"&&original?.signedUrl?{kind:"file",url:original.signedUrl}:null;
 const scores=(Array.isArray(correction?.criterion_scores)?correction.criterion_scores:[]) as {criterion_id:string;title:string;score:number|null;max_score:number}[];
 return <main className="min-h-screen bg-[var(--rsa-bg)] px-3 py-6 text-[var(--rsa-text)] sm:px-6">
  <div className="mx-auto max-w-[1500px] space-y-5">
   <header data-rsa-page-title="group"><Link href="/corrector" className="text-sm font-semibold text-[var(--rsa-link)]">← Voltar à fila</Link><div className="mt-4 flex flex-wrap items-start justify-between gap-3"><div><h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{essay.title}</h1><p className="mt-1 text-sm font-semibold">Aluno: {senderNames.get(essay.id)||"Nome indisponível"}</p><p className="mt-1 text-xs text-[var(--rsa-muted)]">{essay.submitted_at?new Date(essay.submitted_at).toLocaleString("pt-BR",{timeZone:"America/Recife"}):"Data não informada"}</p></div>{completed&&<span className="rounded-lg bg-green-50 px-3 py-2 text-xs font-semibold">Correção concluída</span>}</div></header>
   {!completed&&<div className="flex flex-wrap justify-end"><EssayCancellationControl essayId={essay.id} admin={profile.role==="admin"} pending={!!pending} returnToQueue/></div>}
   {prompt&&<details className="rsa-work-panel rounded-xl border p-3"><summary className="cursor-pointer text-sm font-semibold">Tema proposto: {prompt.title}</summary><p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6">{prompt.statement}</p><EssayThemeDownloads themeId={prompt.id} supportName={prompt.support_pdf_name} sheetName={prompt.answer_sheet_pdf_name}/></details>}
   {completed?<section className="rsa-work-panel space-y-4 rounded-2xl border p-4">
    {correction?.score!==null&&correction?.score!==undefined&&<p className="text-2xl font-bold">Nota: {correction.score} / {correction.rubric_snapshot?.max_score??"—"}</p>}
    {digital?<EssayDigitalResult digital={digital} source={source} audioUrl={audio?.signedUrl||null} scores={scores}/>:null}
    {correction?.general_feedback&&<p className="whitespace-pre-wrap">{correction.general_feedback}</p>}
    {legacy?.signedUrl&&<a href={legacy.signedUrl} target="_blank" rel="noreferrer" className="font-semibold text-[var(--rsa-link)] underline">Abrir arquivo corrigido</a>}
   </section>:pending?<p className="rounded-xl bg-amber-100 p-4 text-sm text-amber-900">Aguarde a decisão da administração antes de continuar esta correção.</p>:<CorrectionWorkspace assignmentId={assignmentId} essayId={essay.id} correctorId={user.id} models={(models||[]) as Rubric[]} preferredRubricId={essay.preferred_rubric_id} text={essay.submission_text} fileUrl={original?.signedUrl||null}
      initialRubricId={correction?.rubric_id||null} initialScores={Object.fromEntries(scores.map(r=>[r.criterion_id,r.score]))} initialScore={correction?.score??null} initialFeedback={correction?.general_feedback||null} initialDigital={digital} initialAudioPath={correction?.audio_storage_path||null} initialAudioUrl={audio?.signedUrl||null} legacyCorrectionUrl={legacy?.signedUrl||null}/>}
  </div>
 </main>;
}
