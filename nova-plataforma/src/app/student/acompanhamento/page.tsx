import {RecentScores} from "@/components/analytics/performance";
import { getRequestRoleProfile } from "@/lib/workspace-context";
import DiagnosticReport from "@/components/simulado/diagnostic-report";
import type { SimuladoDiagnostic } from "@/components/simulado/types";
import Link from "next/link";
import MeetingButton from "@/components/pedagogy/meeting-button";
import BookingControls from "@/components/pedagogy/booking-controls";
import { redirect } from "next/navigation";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";
import { bookAccompanimentSlot } from "./actions";

function formatDate(value:string){return new Date(value).toLocaleString("pt-BR",{timeZone:"America/Recife",weekday:"long",day:"2-digit",month:"long",hour:"2-digit",minute:"2-digit"});}

export default async function StudentAccompanimentPage({searchParams}:{searchParams:Promise<{booked?:string}>}) {
  const supabase=await createSupabaseServerClient();
  const user=await getRequestUser();
  if(!user) redirect("/login");
  const profile=await getRequestRoleProfile(user.id);
  if(profile?.role!=="student") redirect("/");
  const params=await searchParams, now=new Date().toISOString();
  const [{data:slotRows,error:slotsError},{data:wallet,error:walletError},{data:bookings,error:bookingsError}] = await Promise.all([
    supabase.rpc("list_available_unified_simulado_slots"),
    supabase.from("accompaniment_wallet_transactions").select("amount_delta,transaction_type,description,created_at").eq("student_id",user.id).order("created_at",{ascending:false}),
    supabase.from("accompaniment_bookings").select("id,monitor_id,status,monitor_feedback,corrected_file_path,simulado_path,accompaniment_availability_slots(starts_at),accompaniment_monitor_profiles(profiles!accompaniment_monitor_profiles_profile_id_fkey(full_name))").eq("student_id",user.id).order("created_at",{ascending:false})
  ]);
  const slots=(slotRows||[]) as {id:string;starts_at:string;ends_at:string;monitor_id:string}[];
  const balance=(wallet||[]).reduce((sum:any,t:any)=>sum+Number(t.amount_delta),0);
  const {data:autoResults}=await supabase.from("simulado_auto_submissions").select("id,exam_title,created_at,question_count,correct_count,annulled_count").eq("student_id",user.id).order("created_at",{ascending:false}).limit(30);
  const {data:diagnostics}=await supabase.from("simulado_diagnostics").select("*").eq("student_id",user.id);
  const diagnosticByBooking=new Map<string,SimuladoDiagnostic>((diagnostics||[]).map(d=>[d.booking_id,d as SimuladoDiagnostic]));
  const {data:meetingLinks}=await supabase.from("simulado_meeting_links").select("booking_id,meeting_url").eq("student_id",user.id);
  const meetingByBooking=new Map<string,string>((meetingLinks||[]).map(m=>[m.booking_id,m.meeting_url]));
  const correctedUrls = new Map(await Promise.all((bookings || []).map(async (b:any) => {
    if (!b.corrected_file_path) return [b.id, null] as const;
    const { data } = await supabase.storage.from("simulado-acompanhamento").createSignedUrl(b.corrected_file_path, 3600);
    return [b.id, data?.signedUrl || null] as const;
  })));
  return <main className="min-h-screen bg-[#f5f6f1] text-[#20382d]"><header className="border-b border-[#e1e7df] bg-white"><div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5"><Link href="/student" className="text-sm font-semibold text-[#174638]">← Área do aluno</Link><Link href="/student/planos-creditos" className="text-sm text-[#547365]">Planos e créditos</Link></div></header>
    <div className="mx-auto max-w-6xl px-6 py-10"><div data-rsa-page-title="cluster"><p className="text-xs font-semibold uppercase tracking-[.2em] text-[#668173]">Correção e análise de simulados</p><h1 className="mt-2 text-3xl font-semibold text-[#173f33]">Acompanhamento de simulados</h1><p className="mt-2 max-w-3xl text-sm leading-6 text-[#68756d]">Confira seu gabarito sem consumir crédito. Reserve uma chamada individual com o monitor apenas se quiser analisar seu desempenho; a chamada utiliza 1 crédito de acompanhamento.</p></div>
      {params.booked==="1"?<p role="status" className="mt-5 rounded-xl bg-green-50 p-4 text-sm text-green-800">Horário reservado! Seu crédito de acompanhamento foi utilizado.</p>:null}
      {slotsError||walletError||bookingsError?<p className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-700">Não foi possível carregar todos os dados do acompanhamento.</p>:null}
      <div className="mt-6"><RecentScores title="Evolução nas conferências de gabarito" description="Últimas conferências automáticas; percentual bruto de questões válidas (não é TRI)." rows={[...(autoResults||[])].reverse().map(r=>({label:r.exam_title,date:r.created_at,correct:r.correct_count,total:r.question_count-r.annulled_count}))}/></div>
      <section className="mt-6 rounded-2xl border border-[#e1e7df] bg-white p-5"><h2 className="text-xl font-semibold text-[#174638]">Conferência de gabarito</h2><p className="mt-2 text-sm text-[#68756d]">Selecione a prova e envie o cartão-resposta à monitora, ou preencha o cartão digital. Sem agendar e sem utilizar crédito.</p><Link href="/student/acompanhamento/conferir" className="mt-4 inline-block rounded-xl bg-[#174638] px-4 py-3 text-sm font-semibold text-white">Conferir gabarito</Link></section>
      <section className="mt-9"><h2 className="text-xl font-semibold text-[#174638]">Agendar chamada com monitor</h2>{!slots?.length?<p className="mt-4 rounded-xl border border-dashed border-[#cbd8cd] bg-white p-6 text-sm text-[#68756d]">Nenhum monitor disponibilizou horários no momento.</p>:<div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{slots.map(slot=><article key={slot.id} className="rounded-xl border border-[#e1e7df] bg-white p-4"><p className="font-semibold capitalize text-[#174638]">{formatDate(slot.starts_at)}</p><p className="mt-1 text-xs text-[#68756d]">Atendimento de 30 minutos</p><form action={bookAccompanimentSlot} encType="multipart/form-data" className="mt-4 space-y-2"><input type="hidden" name="slot_id" value={slot.id}/>{autoResults?.length?<label className="block text-xs font-medium text-[#53645a]">Conferência já realizada<select name="submission_id" className="mt-1 w-full rounded-lg border p-2 text-xs"><option value="">Selecionar ou anexar arquivo abaixo</option>{autoResults.map(r=><option key={r.id} value={r.id}>{r.exam_title} · {new Date(r.created_at).toLocaleDateString("pt-BR",{timeZone:"America/Recife"})}</option>)}</select></label>:null}<label className="block text-xs font-medium text-[#53645a]">Ou anexe o cartão ou prova respondida (PDF, JPG, PNG ou WEBP; até 15 MB)<input name="simulado" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" className="mt-1 block w-full rounded-lg border border-[#dce4dc] p-2 text-xs"/></label><textarea name="student_notes" rows={2} maxLength={3000} placeholder="Nome da prova e observações para o monitor" className="w-full rounded-lg border border-[#dce4dc] px-3 py-2 text-xs"/><button disabled={balance<1} className="w-full rounded-lg bg-[#174638] px-4 py-2.5 text-sm font-semibold text-white disabled:bg-gray-300">Enviar simulado e reservar</button></form>{balance<1?<p className="mt-2 text-xs text-[#9a5b35]">Você precisa de um crédito de acompanhamento para reservar.</p>:null}</article>)}</div>}</section>
      <section className="mt-10"><h2 className="text-xl font-semibold text-[#174638]">Meus atendimentos</h2>{!bookings?.length?<p className="mt-4 text-sm text-[#68756d]">Você ainda não possui atendimentos agendados.</p>:<div className="mt-4 space-y-3">{bookings.map((b:any)=><article key={b.id} className="rounded-xl border border-[#e1e7df] bg-white p-5"><div className="flex flex-wrap justify-between gap-2"><p className="font-semibold text-[#174638]">{b.accompaniment_availability_slots?.starts_at?formatDate(b.accompaniment_availability_slots.starts_at):"Atendimento"}</p><span className="text-xs text-[#68756d]">{b.status==="completed"?"Concluído":b.status==="cancelled"?"Cancelado":"Agendado"}</span></div><p className="mt-1 text-xs text-[#68756d]">Monitor: {b.accompaniment_monitor_profiles?.profiles?.full_name||"A definir"}</p>{b.corrected_file_path?<a href={correctedUrls.get(b.id) || "#"} target="_blank" rel="noreferrer" className="mt-3 inline-block text-sm font-semibold text-[#477763] underline">Baixar simulado corrigido</a>:null}{b.status==="scheduled"&&meetingByBooking.has(b.id)?<a href={meetingByBooking.get(b.id)} target="_blank" rel="noreferrer" className="mt-3 inline-block rounded-lg bg-[#174638] px-4 py-2 text-sm font-semibold text-white">Entrar na chamada ↗</a>:null}{b.status==="scheduled"&&!meetingByBooking.has(b.id)?<MeetingButton service="simulado" id={b.id}/>:null}{b.status==="scheduled"&&b.accompaniment_availability_slots?.starts_at>now?<BookingControls service="simulado" id={b.id} options={(slots||[]).filter(s=>s.monitor_id===b.monitor_id).map(s=>({value:s.id,label:formatDate(s.starts_at)}))}/>:null}{diagnosticByBooking.has(b.id)?<DiagnosticReport report={diagnosticByBooking.get(b.id)!}/>:null}{b.monitor_feedback?<div className="mt-3 rounded-lg bg-[#f3f6f1] p-4"><p className="text-xs font-semibold text-[#477763]">Devolutiva do monitor</p><p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-[#53645a]">{b.monitor_feedback}</p></div>:null}</article>)}</div>}</section>
    </div></main>;
}
