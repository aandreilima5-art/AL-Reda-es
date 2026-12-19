import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import AccompanimentCalendar from "./calendar";
import { updateAccompanimentBooking } from "./actions";

export default async function AccompanimentMonitorPage() {
  const supabase=await createSupabaseServerClient();
  const {data:{user}}=await supabase.auth.getUser();
  if(!user) redirect("/login");
  const [{data:profile},{data:access}] = await Promise.all([
    supabase.from("profiles").select("full_name").eq("id",user.id).single(),
    supabase.from("accompaniment_monitor_profiles").select("is_enabled").eq("profile_id",user.id).maybeSingle()
  ]);
  if(!access || access.is_enabled !== true) redirect("/");
  const {data:bookings,error}=await supabase.from("accompaniment_bookings")
    .select("id,status,student_notes,monitor_feedback,score,simulado_path,corrected_file_path,created_at,profiles!accompaniment_bookings_student_id_fkey(full_name),accompaniment_availability_slots(starts_at,ends_at)")
    .eq("monitor_id",user.id).order("created_at",{ascending:false});
  const fileUrls = new Map(await Promise.all((bookings || []).map(async (b:any) => {
    if (!b.simulado_path) return [b.id, null] as const;
    const { data } = await supabase.storage.from("simulado-acompanhamento").createSignedUrl(b.simulado_path, 3600);
    return [b.id, data?.signedUrl || null] as const;
  })));
  return <main className="min-h-screen bg-[#f5f6f1] text-[#20382d]"><header className="border-b border-[#e1e7df] bg-white"><div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-5"><Link href="/" className="text-sm font-semibold text-[#174638]">Redações S.A. · Área profissional</Link><div className="flex items-center gap-4"><Link href="/monitoria-interativa" className="text-sm font-semibold text-[#7656a8]">Monitoria interativa</Link><Link href="/admin/acompanhamento" className="text-sm text-[#547365]">Administração</Link></div></div></header>
    <div className="mx-auto max-w-7xl px-6 py-10"><p className="text-xs font-semibold uppercase tracking-[.2em] text-[#668173]">Monitor de acompanhamento</p><h1 className="mt-2 text-3xl font-semibold text-[#173f33]">Olá, {profile?.full_name||"monitor"}.</h1><p className="mt-2 max-w-3xl text-sm leading-6 text-[#68756d]">Libere seus horários para atendimento de correção e análise de simulados. Os agendamentos consomem créditos de acompanhamento dos alunos, sem afetar as demais carteiras.</p><AccompanimentCalendar/>
      <section className="mt-12"><h2 className="text-xl font-semibold text-[#174638]">Solicitações e atendimentos</h2>{error?<p className="mt-4 rounded-xl bg-red-50 p-4 text-sm text-red-700">{error.message}</p>:!bookings?.length?<p className="mt-4 rounded-xl border border-dashed border-[#cbd8cd] bg-white p-6 text-sm text-[#68756d]">Nenhum aluno agendou atendimento ainda.</p>:<div className="mt-4 space-y-3">{bookings.map((b:any)=><article key={b.id} className="rounded-2xl border border-[#e1e7df] bg-white p-5"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold text-[#174638]">{b.profiles?.full_name||"Aluno"}</h3><span className="text-xs text-[#68756d]">{b.accompaniment_availability_slots?.starts_at?new Date(b.accompaniment_availability_slots.starts_at).toLocaleString("pt-BR",{timeZone:"America/Recife"}):"Horário"}</span></div><p className="mt-1 text-xs text-[#879187]">Status: {b.status}</p>{b.simulado_path?<a href={fileUrls.get(b.id) || "#"} target="_blank" rel="noreferrer" className="mt-3 inline-block text-sm font-semibold text-[#477763] underline">Abrir arquivo do simulado enviado</a>:<p className="mt-3 text-xs text-amber-700">O aluno não anexou um arquivo.</p>}{b.student_notes?<p className="mt-3 whitespace-pre-wrap text-sm text-[#53645a]">{b.student_notes}</p>:null}<form action={updateAccompanimentBooking} className="mt-4 grid gap-3"><input type="hidden" name="booking_id" value={b.id}/><label className="text-xs font-medium text-[#53645a]">Nota do simulado (0 a 1000)<input type="number" name="score" min="0" max="1000" step="1" defaultValue={b.score ?? ""} placeholder="Ex.: 780" className="mt-1 w-full rounded-xl border border-[#dce4dc] px-3 py-3 text-sm"/></label><label className="text-xs font-medium text-[#53645a]">Devolutiva sobre o simulado<textarea name="monitor_feedback" rows={3} defaultValue={b.monitor_feedback||""} placeholder="Registre a análise, os pontos de melhoria e as orientações..." className="mt-1 w-full rounded-xl border border-[#dce4dc] px-3 py-3 text-sm"/></label><label className="block text-xs font-medium text-[#53645a]">Arquivo corrigido (PDF, JPG, PNG ou WEBP; até 15 MB)<input name="corrected_file" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" className="mt-1 block w-full rounded-lg border border-[#dce4dc] p-2 text-xs"/></label><div className="flex flex-wrap items-center gap-3"><select name="status" defaultValue={b.status} className="rounded-lg border border-[#dce4dc] bg-white px-3 py-2 text-sm"><option value="scheduled">Em andamento</option><option value="completed">Concluído</option></select><button className="rounded-lg bg-[#174638] px-4 py-2.5 text-sm font-semibold text-white">Salvar devolutiva</button></div></form></article>)}</div>}</section>
    </div></main>;
}
