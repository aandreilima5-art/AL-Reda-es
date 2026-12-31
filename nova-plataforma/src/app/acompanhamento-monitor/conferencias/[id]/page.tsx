import MediaDisplay from "@/components/monitoria/media-display";
import {loadMonitoringMedia} from "@/lib/supabase/monitoring-media";
import Link from "next/link";
import {notFound,redirect} from "next/navigation";
import {createSupabaseServerClient,getRequestUser} from "@/lib/supabase/server";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
import {getSimuladoHistory} from "@/lib/simulado-history-server";
import EvolutionPanel from "@/components/simulado/evolution-panel";
import type {SimuladoQuestion} from "@/components/simulado/types";
import MonitorSheetReview from "@/components/simulado/monitor-sheet-review";
import AutoResultCard from "@/components/simulado/auto-result";
import type {AutoResult} from "@/components/simulado/auto-types";
export const dynamic="force-dynamic";
export default async function SheetReviewPage({params}:{params:Promise<{id:string}>}){
 const {id}=await params;
 const user=await getRequestUser();if(!user)redirect("/login");
 const s=await createSupabaseServerClient();const {data:allowed,error:accessError}=await s.rpc("can_manage_simulado_exams");if(accessError||allowed!==true)redirect("/");
 if(!/^[0-9a-f-]{36}$/i.test(id))notFound();
 const admin=createSupabaseAdminClient();
 const {data:r,error}=await admin.from("simulado_sheet_requests").select("*").eq("id",id).maybeSingle();
 if(error||!r)notFound();
 const [{data:profile},{data:link,error:fileError},{data:e,error:examError},{data:result}]=await Promise.all([
  admin.from("profiles").select("full_name").eq("id",r.student_id).maybeSingle(),
  admin.storage.from("simulado-acompanhamento").createSignedUrl(r.file_path,900),
  admin.from("simulado_exams").select("id,question_count,original_start,alternatives,questions,published").eq("id",r.exam_id).maybeSingle(),
  r.result_id?admin.from("simulado_auto_submissions").select("id,exam_title,question_count,correct_count,wrong_count,blank_count,annulled_count,groups,detail,created_at").eq("id",r.result_id).maybeSingle():Promise.resolve({data:null})
 ]);
 const media=await loadMonitoringMedia(s,"simulado",[r.id]);
 const available=!examError&&!!e&&e.published&&e.question_count===r.question_count&&e.original_start===r.original_start&&e.alternatives===r.alternatives&&Array.isArray(e.questions)&&e.questions.length===r.question_count;
 const history=await getSimuladoHistory(r.student_id,r.created_at,{resultId:r.result_id||undefined});
 const positions=available?(e!.questions as {number:number;original_number?:number;answer:string}[]).map((q,i)=>({number:q.original_number??r.original_start+i,annulled:q.answer==="X"})):[];
 return <main className="mx-auto max-w-5xl space-y-5 px-4 py-8"><Link href="/acompanhamento-monitor/conferencias" className="text-sm text-[var(--rsa-link)]">← Fila de cartões</Link><div data-rsa-page-title="cluster"><h1 className="text-2xl font-bold">{r.exam_title}</h1><p>{profile?.full_name||"Aluno"} · {new Date(r.created_at).toLocaleString("pt-BR",{timeZone:"America/Recife"})}</p></div>
 <div className="rounded-xl border border-[var(--rsa-line)] p-4 space-y-2"><h2 className="font-semibold">Cartão-resposta enviado</h2>{fileError||!link?.signedUrl?<p role="alert">Não foi possível abrir o arquivo. Atualize a página.</p>:<><a href={link.signedUrl} target="_blank" rel="noreferrer" className="inline-block rsa-action rounded-xl px-4 py-2.5 text-sm font-semibold">Abrir foto ou PDF em outra aba</a><p className="text-xs text-[var(--rsa-muted)]">Confira as marcações no arquivo original e lance as respostas abaixo.</p></>}</div>
 {r.status==="pending"?<>{!available?<p role="alert">A prova está indisponível ou foi alterada. Não é possível finalizar a correção.</p>:null}<MonitorSheetReview id={r.id} positions={positions} alternatives={r.alternatives} canCorrect={available&&!!link?.signedUrl} questions={available?e!.questions as SimuladoQuestion[]:[]} history={history.attempts} historyError={history.error} examTitle={r.exam_title} examId={r.exam_id}/></>:<section className="space-y-2"><p className="font-semibold">{r.status==="completed"?"Conferência concluída":"Cartão devolvido para reenvio"}</p>{r.feedback&&<p className="whitespace-pre-wrap">{r.feedback}</p>}<MediaDisplay media={media} id={r.id} side="answer"/>{result&&<><AutoResultCard result={{...result,alternatives:r.alternatives} as AutoResult}/><EvolutionPanel groups={(result as AutoResult).groups} history={history.attempts} error={history.error} examTitle={r.exam_title} examId={r.exam_id} currentDate={r.created_at}/></>}</section>}
 </main>;
}
