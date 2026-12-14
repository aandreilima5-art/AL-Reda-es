import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { bookAccompanimentSlot } from "./actions";

function formatDate(value:string){return new Date(value).toLocaleString("pt-BR",{timeZone:"America/Recife",weekday:"long",day:"2-digit",month:"long",hour:"2-digit",minute:"2-digit"});}

export default async function StudentAccompanimentPage({searchParams}:{searchParams:Promise<{booked?:string}>}) {
  const supabase=await createSupabaseServerClient();
  const {data:{user}}=await supabase.auth.getUser();
  if(!user) redirect("/login");
  const {data:profile}=await supabase.from("profiles").select("role").eq("id",user.id).single();
  if(profile?.role!=="student") redirect("/");
  const params=await searchParams, now=new Date().toISOString();
  const [{data:slots,error:slotsError},{data:wallet,error:walletError},{data:bookings,error:bookingsError}] = await Promise.all([
    supabase.from("accompaniment_availability_slots").select("id,starts_at,ends_at,monitor_id").eq("status","available").gte("starts_at",now).order("starts_at").limit(100),
    supabase.from("accompaniment_wallet_transactions").select("amount_delta,transaction_type,description,created_at").eq("student_id",user.id).order("created_at",{ascending:false}),
    supabase.from("accompaniment_bookings").select("id,status,monitor_feedback,corrected_file_path,simulado_path,accompaniment_availability_slots(starts_at),accompaniment_monitor_profiles(profiles!accompaniment_monitor_profiles_profile_id_fkey(full_name))").eq("student_id",user.id).order("created_at",{ascending:false})
  ]);
  const balance=(wallet||[]).reduce((sum:any,t:any)=>sum+Number(t.amount_delta),0);
  const correctedUrls = new Map(await Promise.all((bookings || []).map(async (b:any) => {
    if (!b.corrected_file_path) return [b.id, null] as const;
    const { data } = await supabase.storage.from("simulado-acompanhamento").createSignedUrl(b.corrected_file_path, 3600);
    return [b.id, data?.signedUrl || null] as const;
  })));
  return <main className="min-h-screen bg-[#f5f6f1] text-[#20382d]"><header className="border-b border-[#e1e7df] bg-white"><div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5"><Link href="/student" className="text-sm font-semibold text-[#174638]">← Área do aluno</Link><Link href="/planos" className="text-sm text-[#547365]">Comprar créditos</Link></div></header>
    <div className="mx-auto max-w-6xl px-6 py-10"><p className="text-xs font-semibold uppercase tracking-[.2em] text-[#668173]">Correção e análise de simulados</p><h1 className="mt-2 text-3xl font-semibold text-[#173f33]">Acompanhamento de simulados</h1><p className="mt-2 max-w-3xl text-sm leading-6 text-[#68756d]">Agende um atendimento com um monitor especializado para analisar seu desempenho em simulados. Cada agendamento utiliza 1 crédito de acompanhamento, sem consumir créditos de correção de redação, monitoria de redação ou mentoria.</p>
      {params.booked==="1"?<p role="status" className="mt-5 rounded-xl bg-green-50 p-4 text-sm text-green-800">Horário reservado! Seu crédito de acompanhamento foi utilizado.</p>:null}
      {slotsError||walletError||bookingsError?<p className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-700">Não foi possível carregar todos os dados do acompanhamento.</p>:null}
      <section className="mt-7 rounded-2xl border border-[#e1e7df] bg-white p-6"><p className="text-sm text-[#68756d]">Seus créditos de acompanhamento disponíveis</p><p className="mt-1 text-4xl font-semibold text-[#174638]">{Math.max(0,balance)}</p><p className="mt-1 text-xs text-[#879187]">Carteira exclusiva para análise de simulados.</p></section>
      <section className="mt-9"><h2 className="text-xl font-semibold text-[#174638]">Horários disponíveis</h2>{!slots?.length?<p className="mt-4 rounded-xl border border-dashed border-[#cbd8cd] bg-white p-6 text-sm text-[#68756d]">Nenhum monitor disponibilizou horários no momento.</p>:<div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{slots.map(slot=><article key={slot.id} className="rounded-xl border border-[#e1e7df] bg-white p-4"><p className="font-semibold capitalize text-[#174638]">{formatDate(slot.starts_at)}</p><p className="mt-1 text-xs text-[#68756d]">Atendimento de 30 minutos</p><form action={bookAccompanimentSlot} encType="multipart/form-data" className="mt-4 space-y-2"><input type="hidden" name="slot_id" value={slot.id}/><label className="block text-xs font-medium text-[#53645a]">Arquivo do simulado (PDF, JPG, PNG ou WEBP; até 15 MB)<input name="simulado" type="file" required accept="application/pdf,image/jpeg,image/png,image/webp" className="mt-1 block w-full rounded-lg border border-[#dce4dc] p-2 text-xs"/></label><textarea name="student_notes" rows={2} maxLength={3000} placeholder="Observações para o monitor (opcional)" className="w-full rounded-lg border border-[#dce4dc] px-3 py-2 text-xs"/><button disabled={balance<1} className="w-full rounded-lg bg-[#174638] px-4 py-2.5 text-sm font-semibold text-white disabled:bg-gray-300">Enviar simulado e reservar</button></form>{balance<1?<p className="mt-2 text-xs text-[#9a5b35]">Você precisa de um crédito de acompanhamento para reservar.</p>:null}</article>)}</div>}</section>
      <section className="mt-10"><h2 className="text-xl font-semibold text-[#174638]">Meus atendimentos</h2>{!bookings?.length?<p className="mt-4 text-sm text-[#68756d]">Você ainda não possui atendimentos agendados.</p>:<div className="mt-4 space-y-3">{bookings.map((b:any)=><article key={b.id} className="rounded-xl border border-[#e1e7df] bg-white p-5"><div className="flex flex-wrap justify-between gap-2"><p className="font-semibold text-[#174638]">{b.accompaniment_availability_slots?.starts_at?formatDate(b.accompaniment_availability_slots.starts_at):"Atendimento"}</p><span className="text-xs text-[#68756d]">{b.status==="completed"?"Concluído":b.status==="cancelled"?"Cancelado":"Agendado"}</span></div><p className="mt-1 text-xs text-[#68756d]">Monitor: {b.accompaniment_monitor_profiles?.profiles?.full_name||"A definir"}</p>{b.corrected_file_path?<a href={correctedUrls.get(b.id) || "#"} target="_blank" rel="noreferrer" className="mt-3 inline-block text-sm font-semibold text-[#477763] underline">Baixar simulado corrigido</a>:null}{b.monitor_feedback?<div className="mt-3 rounded-lg bg-[#f3f6f1] p-4"><p className="text-xs font-semibold text-[#477763]">Devolutiva do monitor</p><p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-[#53645a]">{b.monitor_feedback}</p></div>:null}</article>)}</div>}</section>
    </div></main>;
}
