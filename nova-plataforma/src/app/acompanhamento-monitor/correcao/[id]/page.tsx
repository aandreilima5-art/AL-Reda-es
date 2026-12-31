import Link from "next/link";
import {redirect,notFound} from "next/navigation";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";
import {getSimuladoHistory} from "@/lib/simulado-history-server";
import DiagnosticEditor from "./diagnostic-editor";
import DiagnosticReport from "@/components/simulado/diagnostic-report";
import type {SimuladoExam,SimuladoDiagnostic} from "@/components/simulado/types";

export default async function CorrectionPage({params}:{params:Promise<{id:string}>}) {
 const s=await createSupabaseServerClient();
 const user=await getRequestUser();if(!user)redirect("/login");
 const {data:access}=await s.from("accompaniment_monitor_profiles").select("is_enabled").eq("profile_id",user.id).maybeSingle();
 if(!access?.is_enabled)redirect("/");
 const {id}=await params;
 const {data:booking}=await s.from("accompaniment_bookings").select("id,simulado_path,status,student_notes,student_id,accompaniment_availability_slots(starts_at)").eq("id",id).eq("monitor_id",user.id).maybeSingle();
 if(!booking||booking.status==="cancelled")notFound();
 const [{data:exams,error:examsError},{data:existing,error:reportError},signed,{error:pedagogyError},{data:assessment}]=await Promise.all([
   s.from("simulado_exams").select("id,title,question_count,alternatives,questions,published,original_start,source_key").eq("published",true).order("created_at",{ascending:false}),
   s.from("simulado_diagnostics").select("*").eq("booking_id",id).maybeSingle(),
   booking.simulado_path?s.storage.from("simulado-acompanhamento").createSignedUrl(booking.simulado_path,3600):Promise.resolve({data:null}),
   s.rpc("get_pedagogical_profile",{target_student:booking.student_id}),
   s.from("simulado_pedagogical_assessments").select("*").eq("booking_id",id).maybeSingle()
 ]);
 const history=await getSimuladoHistory(booking.student_id,existing?.updated_at||new Date().toISOString(),{bookingId:id});
 return <main className="min-h-screen bg-[#f5f6f1] text-[#20382d]"><div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
  <div className="flex flex-wrap justify-between gap-3"><Link href="/acompanhamento-monitor" className="text-sm font-semibold">← Voltar à agenda</Link><Link href="/acompanhamento-monitor/provas" className="text-sm font-semibold underline">Banco de provas</Link></div>
  <div data-rsa-page-title="cluster"><h1 className="mt-5 text-3xl font-semibold text-[#174638]">Correção diagnóstica</h1><p className="mt-2 text-sm text-[#68756d]">Selecione a prova e importe as marcações do cartão-resposta ou preencha manualmente. O sistema calcula os resultados por conteúdo.</p></div>
  {signed.data?.signedUrl?<a href={signed.data.signedUrl} target="_blank" rel="noreferrer" className="mt-4 inline-block rounded-lg border bg-white px-4 py-3 text-sm font-semibold">Abrir arquivo enviado ↗</a>:null}
  {booking.student_notes?<p className="mt-3 rounded-lg bg-white p-3 text-sm">{booking.student_notes}</p>:null}
  {examsError||reportError||pedagogyError?<p className="mt-4 rounded-lg bg-amber-50 p-4 text-sm text-amber-800">O módulo ainda não está disponível. Verifique a migração do banco.</p>:<><DiagnosticEditor bookingId={id} exams={(exams||[]) as SimuladoExam[]} existing={existing as SimuladoDiagnostic|null} history={history.attempts} historyError={history.error} assessment={assessment}/>{existing?<DiagnosticReport report={existing as SimuladoDiagnostic}/>:null}</>}
 </div></main>;
}
