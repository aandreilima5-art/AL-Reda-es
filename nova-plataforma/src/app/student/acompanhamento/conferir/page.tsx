import MediaDisplay from "@/components/monitoria/media-display";
import {loadMonitoringMedia} from "@/lib/supabase/monitoring-media";
import Link from "next/link";
import {redirect} from "next/navigation";
import {createSupabaseServerClient,getRequestUser} from "@/lib/supabase/server";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
import {getRequestRoleProfile} from "@/lib/workspace-context";
import AutoSheet from "@/components/simulado/auto-sheet";
import AutoResultCard from "@/components/simulado/auto-result";
import type {AutoExam,AutoResult} from "@/components/simulado/auto-types";
export const dynamic="force-dynamic";
export default async function ConferirPage(){
 const user=await getRequestUser();if(!user)redirect("/login");
 const p=await getRequestRoleProfile(user.id);if(p?.role!=="student")redirect("/");
 const s=await createSupabaseServerClient(),admin=createSupabaseAdminClient();
 const [{data:exams,error},{data:results,error:historyError}]=await Promise.all([admin.from("simulado_exams").select("id,title,question_count,alternatives,original_start,source_key").eq("published",true).order("title"),s.from("simulado_auto_submissions").select("id,exam_id,exam_title,question_count,correct_count,wrong_count,blank_count,annulled_count,groups,detail,created_at").eq("student_id",user.id).order("created_at",{ascending:false}).limit(30)]);
 const {data:sent,error:sentError}=await admin.from("simulado_sheet_requests").select("id,exam_title,status,feedback,created_at,reviewed_at").eq("student_id",user.id).order("created_at",{ascending:false}).limit(30);
 const media=await loadMonitoringMedia(s,"simulado",(sent||[]).map(r=>r.id));
 return <main className="mx-auto max-w-6xl space-y-5 px-4 py-8"><Link href="/student/acompanhamento" className="text-sm text-[var(--rsa-link)]">← Acompanhamento de simulados</Link><div data-rsa-page-title="cluster"><h1 className="text-3xl font-bold">Conferência de gabarito</h1><p className="text-sm text-[var(--rsa-muted)]">Envie seu cartão para a monitora de simulados ou confira no cartão digital, sem agendamento nem consumo de crédito.</p></div>
 {error?<p role="alert">Não foi possível carregar o banco de provas.</p>:<AutoSheet exams={(exams||[]) as AutoExam[]}/>}
 <h2 className="text-xl font-semibold">Meus cartões enviados à monitora</h2>
 {sentError?<p role="alert">Não foi possível carregar os envios.</p>:!sent?.length?<p className="text-sm text-[var(--rsa-muted)]">Nenhum cartão enviado.</p>:sent.map(r=><article key={r.id} className="rounded-xl border border-[var(--rsa-line)] bg-[var(--rsa-surface)] p-4"><div className="flex flex-wrap justify-between gap-2"><h3 className="font-semibold">{r.exam_title}</h3><span className="text-sm font-semibold">{r.status==="completed"?"Conferido":r.status==="returned"?"Devolvido para reenvio":"Aguardando monitora"}</span></div><p className="text-xs text-[var(--rsa-muted)]">{new Date(r.created_at).toLocaleString("pt-BR",{timeZone:"America/Recife"})}</p>{r.feedback&&<p className="mt-2 text-sm whitespace-pre-wrap">{r.feedback}</p>}<MediaDisplay media={media} id={r.id} side="answer"/>{r.status==="completed"&&<p className="mt-2 text-sm">Resultado disponível em Minhas conferências recentes.</p>}</article>)}
 <h2 className="text-xl font-semibold">Minhas conferências recentes</h2>{historyError?<p>Não foi possível carregar o histórico.</p>:!results?.length?<p className="text-sm">Nenhuma conferência realizada.</p>:results.map(r=><AutoResultCard key={r.id} result={{...r,alternatives:exams?.find(e=>e.id===r.exam_id)?.alternatives} as AutoResult}/>)}
 </main>;
}
