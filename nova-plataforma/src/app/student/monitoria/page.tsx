import Link from "next/link";
import MeetingButton from "@/components/pedagogy/meeting-button";
import BookingControls from "@/components/pedagogy/booking-controls";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { bookMonitoringSlot } from "./actions";

function formatDate(value: string) {
  return new Date(value).toLocaleString("pt-BR", {
    timeZone: "America/Recife", weekday: "long", day: "2-digit",
    month: "long", hour: "2-digit", minute: "2-digit"
  });
}

export default async function StudentMonitoringPage() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("role,full_name").eq("id", user.id).single();
  if (profile?.role !== "student") redirect("/");
  const [slotsResult, creditsResult, limitResult, walletResult] = await Promise.all([
    supabase.rpc("list_student_monitoring_slots"),
    supabase.from("essay_credit_transactions")
      .select("amount_delta").eq("student_id", user.id),
    supabase.from("monitoring_credit_transactions")
      .select("amount_delta").eq("student_id", user.id),
    supabase.from("monitoring_wallet_transactions")
      .select("amount_delta").eq("student_id", user.id)
  ]);
  type MonitoringSlot = { id: string; starts_at: string; ends_at: string; status: string; booked_by: string | null; corrector_name: string };
  const slots: MonitoringSlot[] = (slotsResult.data || []) as MonitoringSlot[];
  const available = slots.filter(slot => slot.status === "available");
  const booked = slots.filter(slot => slot.status === "booked" && slot.booked_by === user.id);
  const totalBalance = (creditsResult.data || []).reduce((sum, item) => sum + Number(item.amount_delta), 0);
  const monitoringBalance = (walletResult.data || []).reduce((sum, item) => sum + Number(item.amount_delta), 0);
  const monitoringLimitRemaining = (limitResult.data || []).reduce((sum, item) => sum + Number(item.amount_delta), 0);
  const canBook = monitoringBalance > 0 && monitoringLimitRemaining > 0;
  return <main className="min-h-screen bg-[#f5f6f1] text-[#20382d]">
    <header className="border-b border-[#e1e7df] bg-white"><div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
      <Link href="/student" className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#174638] text-sm font-semibold text-white">AM</span><span className="text-sm font-semibold text-[#174638]">Área do aluno</span></Link>
      <Link href="/student" className="text-sm font-medium text-[#547365]">Voltar ao painel</Link>
    </div></header>
    <div className="mx-auto max-w-6xl px-6 py-10">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#668173]">Acompanhamento individual</p>
      <h1 className="mt-2 text-3xl font-semibold text-[#173f33]">Agendar monitoria de redação</h1><Link href="/student/historico#redacoes" className="mt-3 inline-block rounded-lg border border-[#477763]/30 px-4 py-2 text-sm font-semibold text-[#477763]">Ver minhas devolutivas e notas</Link>
      <p className="mt-2 text-sm text-[#68756d]">Esta agenda utiliza exclusivamente créditos de monitoria de redação. Os créditos de acompanhamento de simulados ficam em uma carteira própria, na área Acompanhamento de simulados. Os créditos de mentoria também são independentes.</p>
      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        <div className="rounded-2xl border border-[#dce5dc] bg-white p-5">
          <p className="text-sm text-[#68756d]">Saldo de créditos de correção</p>
          <p className="mt-1 text-3xl font-semibold text-[#174638]">{totalBalance}</p>
          <p className="mt-1 text-xs text-[#879187]">Utilizados exclusivamente para envio de redações.</p>
        </div>
        <div className="rounded-2xl border border-[#dce5dc] bg-white p-5">
          <p className="text-sm text-[#68756d]">Créditos de monitoria de redação disponíveis</p>
          <p className="mt-1 text-3xl font-semibold text-[#174638]">{Math.max(0, monitoringBalance)}</p>
          <p className="mt-1 text-xs text-[#879187]">Carteira independente; cada agendamento consome 1 crédito.</p>
        </div>
      </div>
      {slotsResult.error || creditsResult.error || limitResult.error || walletResult.error ? <p className="mt-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">Não foi possível carregar a agenda e seus créditos. Tente novamente mais tarde.</p> : null}
      <section className="mt-8">
        <h2 className="text-xl font-semibold text-[#174638]">Horários disponíveis</h2>
        {available.length === 0 ? <p className="mt-4 rounded-xl border border-dashed border-[#cbd8cd] bg-white p-6 text-sm text-[#68756d]">Ainda não há horários disponíveis. Volte mais tarde para consultar a agenda.</p> :
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {available.map(slot => <article key={slot.id} className="rounded-xl border border-[#e1e7df] bg-white p-4">
              <p className="font-semibold capitalize text-[#174638]">{formatDate(slot.starts_at)}</p>
              <p className="mt-1 text-xs text-[#68756d]">Duração: 30 minutos</p><p className="mt-1 text-xs text-[#68756d]">Monitor: {slot.corrector_name}</p>
              <form action={bookMonitoringSlot} className="mt-4">
                <input type="hidden" name="slot_id" value={slot.id} />
                <label className="mb-3 block text-xs font-semibold">Anexe sua redação (PDF, até 4 MB)<input name="essay_pdf" type="file" accept="application/pdf" required className="mt-1 block w-full rounded-lg border p-2 text-xs"/></label><button disabled={!canBook} className="w-full rounded-lg bg-[#174638] px-4 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:bg-gray-300">Reservar horário</button>
              </form>
              {!canBook ? <p className="mt-2 text-xs text-[#9a5b35]">{monitoringBalance < 1 ? "Você não possui créditos de monitoria de redação disponíveis." : "Você atingiu o limite de monitorias definido para sua conta."}</p> : null}
            </article>)}
          </div>}
      </section>
      <section className="mt-10">
        <h2 className="text-xl font-semibold text-[#174638]">Minha monitoria agendada</h2>
        {booked.length === 0 ? <p className="mt-4 text-sm text-[#68756d]">Você ainda não possui monitorias futuras agendadas.</p> :
          <div className="mt-4 space-y-3">{booked.map(slot => <div key={slot.id} className="rounded-xl border border-[#dce5dc] bg-white p-4"><p className="font-semibold capitalize text-[#174638]">{formatDate(slot.starts_at)}</p><p className="mt-1 text-xs text-[#68756d]">Monitor: {slot.corrector_name}</p><p className="mt-1 text-xs text-[#68756d]">Agendamento confirmado · 30 minutos</p><MeetingButton service="essay" id={slot.id}/><BookingControls service="essay" id={slot.id} options={available.map(s=>({value:s.id,label:formatDate(s.starts_at)+" · "+s.corrector_name}))}/></div>)}</div>}
      </section>
    </div>
  </main>;
}
