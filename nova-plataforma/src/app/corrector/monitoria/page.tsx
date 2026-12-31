import AgendaOverview from "@/components/agenda/agenda-overview";
import { getRequestRoleProfile } from "@/lib/workspace-context";
import Link from "next/link";
import MonitoringIntakeSummary from "@/components/pedagogy/monitoring-intake-summary";
import type {MonitoringIntake} from "@/lib/pedagogy/monitoring-intake";
import StartSession from "@/components/pedagogy/start-session";
import { redirect } from "next/navigation";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";
import MonitoringCalendar from "./calendar";
import { cancelMonitoringBooking, confirmMonitoringBooking, sendMonitoringMessage } from "./actions";

type ManagedSlot = {
  id: string;
  starts_at: string;
  ends_at: string;
  status: "available" | "booked" | "cancelled";
  booked_by: string | null;
  student_name: string | null;
  corrector_confirmed_at: string | null;
  cancelled_at: string | null;
  cancellation_reason: string | null;
};

type RecentAttendance = {
  id: string;
  starts_at: string;
  ends_at: string;
  booked_by: string;
  student_name: string | null;
  report_id: string | null;
  score: number | null;
  score_max: number | null;
  recorded_at: string | null;
};

function dateLabel(value: string) {
  return new Date(value).toLocaleString("pt-BR", {
    timeZone: "America/Recife", weekday: "long", day: "2-digit",
    month: "long", year: "numeric", hour: "2-digit", minute: "2-digit"
  });
}

export default async function CorrectorMonitoringPage({
  searchParams
}: {
  searchParams: Promise<{ updated?: string; historyPage?: string }>;
}) {
  const supabase = await createSupabaseServerClient();
  const user=await getRequestUser();
  if (!user) redirect("/login");
  const profile=await getRequestRoleProfile(user.id);
  const { data: correctorAccess } = await supabase.from("corrector_profiles").select("profile_id,is_enabled").eq("profile_id", user.id).maybeSingle();
  if (!profile || !correctorAccess?.is_enabled) redirect("/");

  const params = await searchParams;
  const pageValue = Number(params.historyPage || "1");
  const historyPage = Number.isSafeInteger(pageValue) && pageValue > 0 ? Math.min(pageValue, 100000) : 1;
  const start = new Date();
  const end = new Date();
  end.setDate(end.getDate() + 60);
  const { data: rawSlots, error } = await supabase.rpc("list_corrector_monitoring_slots", {
    range_start: start.toISOString(),
    range_end: end.toISOString()
  });
  const slots = (rawSlots || []) as ManagedSlot[];
  const upcoming = slots.filter(slot => new Date(slot.starts_at) >= start);
  const booked = upcoming.filter(slot => slot.status === "booked");
  const available = upcoming.filter(slot => slot.status === "available");
  const cancelled = slots.filter(slot => slot.status === "cancelled");
  const {data:rawHistory,error:historyError} = await supabase.rpc("list_essay_monitoring_history", {target_offset:(historyPage-1)*20});
  const history = (rawHistory || []) as RecentAttendance[];
  const recent = history.slice(0,20);
  const intakeIds=[...booked,...recent].map(s=>s.id);
  const {data:intakes,error:intakesError}=intakeIds.length?await supabase.rpc("list_essay_monitoring_intakes",{target_slots:intakeIds}):{data:[],error:null};
  const intakeBySlot=new Map(((intakes||[]) as MonitoringIntake[]).map(i=>[i.booking_id,i] as const));
  const {data:room}=await supabase.from("professional_meeting_rooms").select("meeting_url").eq("professional_id",user.id).eq("service","essay").maybeSingle();
  const pdfs=new Map(await Promise.all(booked.map(async slot=>{
    const {data:path}=await supabase.rpc("monitoring_pdf_path",{target_slot_id:slot.id});
    if(!path)return [slot.id,null] as const;
    const {data}=await supabase.storage.from("monitoring-essays").createSignedUrl(path,900,{download:"redacao.pdf"});
    return [slot.id,data?.signedUrl||null] as const;
  })));

  return <main className="min-h-screen bg-[#f5f6f1] text-[#20382d]">
    <header className="border-b border-[#e1e7df] bg-white"><div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-5">
      <Link href="/corrector" className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#174638] text-sm font-semibold text-[#f3f1e9]">AM</span><span className="text-sm font-semibold text-[#174638]">Painel do corretor</span></Link>
      <Link href="/corrector" className="text-sm font-medium text-[#547365]">Voltar à área do corretor</Link>
    </div></header>
    <div className="mx-auto max-w-7xl px-6 py-10">
      <div data-rsa-page-title="cluster"><p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#668173]">Atendimento individual</p>
      <h1 className="mt-2 text-3xl font-semibold text-[#173f33]">Monitoria de redação</h1><Link href="/profissional/salas" className="mt-3 inline-block rounded-lg border px-4 py-2 text-sm font-semibold">Configurar sala do Google Meet</Link>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-[#68756d]">Gerencie seus horários, acompanhe quem reservou, confirme sua disponibilidade e cancele atendimentos quando necessário. Ao cancelar, o crédito e o limite de monitoria do aluno são devolvidos automaticamente.</p></div>
      {params.updated === "confirmed" ? <p role="status" className="mt-5 rounded-xl bg-green-50 p-4 text-sm text-green-800">Disponibilidade confirmada para esse atendimento.</p> : null}
      {params.updated === "cancelled" ? <p role="status" className="mt-5 rounded-xl bg-amber-50 p-4 text-sm text-amber-800">Reserva cancelada. Os créditos e o limite do aluno foram estornados.</p> : null}\n      {params.updated === "message" ? <p role="status" className="mt-5 rounded-xl bg-green-50 p-4 text-sm text-green-800">Mensagem registrada. O aluno receberá o aviso por e-mail e poderá responder em Mensagens.</p> : null}
      {intakesError&&<p role="alert" className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-700">Não foi possível carregar as fichas de pré-atendimento.</p>}
      {error ? <p role="alert" className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-700">Não foi possível carregar as reservas. {error.message}</p> : null}

      <section className="mt-7 grid gap-4 sm:grid-cols-3">
        <article className="rounded-2xl border border-[#e1e7df] bg-white p-5"><p className="text-sm text-[#68756d]">Reservas recebidas</p><p className="mt-2 text-3xl font-semibold text-[#174638]">{booked.length}</p><p className="mt-1 text-xs text-[#879187]">Alunos que já marcaram.</p></article>
        <article className="rounded-2xl border border-[#e1e7df] bg-white p-5"><p className="text-sm text-[#68756d]">Horários livres</p><p className="mt-2 text-3xl font-semibold text-[#174638]">{available.length}</p><p className="mt-1 text-xs text-[#879187]">Disponibilizados, mas ainda sem reserva.</p></article>
        <article className="rounded-2xl border border-[#e1e7df] bg-white p-5"><p className="text-sm text-[#68756d]">Cancelamentos registrados</p><p className="mt-2 text-3xl font-semibold text-[#174638]">{cancelled.length}</p><p className="mt-1 text-xs text-[#879187]">Histórico dos últimos 60 dias.</p></article>
      </section>

      <section id="atendimentos-recentes" className="mt-10 scroll-mt-6">
        <h2 className="text-xl font-semibold text-[#174638]">Atendimentos recentes</h2>
        <p className="mt-1 text-sm text-[#68756d]">Acesse as monitorias que já começaram, registre as notas e mantenha o histórico de cada aluno atualizado.</p>
        {historyError ? <p role="alert" className="mt-4 rounded-xl bg-red-50 p-4 text-sm text-red-700">Não foi possível carregar o histórico de atendimentos. Tente novamente.</p> : recent.length === 0 ? <p className="mt-4 rounded-xl border border-dashed border-[#cbd8cd] bg-white p-6 text-sm text-[#68756d]">Nenhum atendimento nesta página do histórico.</p> :
          <div className="mt-4 space-y-3">{recent.map(slot=><article key={slot.id} className="rounded-2xl border border-[#dce5dc] bg-white p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><h3 className="text-lg font-semibold text-[#174638]">{slot.student_name || "Aluno sem nome cadastrado"}</h3><p className="mt-1 text-sm capitalize text-[#68756d]">{dateLabel(slot.starts_at)}</p>
                {slot.report_id && <p className="mt-2 text-sm font-semibold">{slot.score !== null ? "Nota da monitoria: "+slot.score+"/"+slot.score_max : "Registro salvo sem nota"}</p>}
              </div>
              <span className={"rounded-full px-3 py-1 text-xs font-semibold "+(slot.report_id?"bg-[#e7f1e9] text-[#315e49]":"bg-amber-50 text-amber-800")}>{slot.report_id?"Registro salvo":new Date(slot.ends_at)>start?"Em horário de atendimento":"Registro pendente"}</span>
            </div>
            <MonitoringIntakeSummary intake={intakeBySlot.get(slot.id)}/>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Link href={"/profissional/aluno/"+slot.booked_by+"?tab=prontuario&service=essay&booking="+slot.id} className="rounded-lg bg-[#174638] px-4 py-2.5 text-sm font-semibold text-white">Abrir prontuário</Link>
              {slot.report_id && slot.recorded_at && <span className="text-xs text-[#68756d]">Última atualização: {dateLabel(slot.recorded_at)}</span>}
            </div>
          </article>)}</div>}
        {(historyPage>1 || history.length>20) && <nav aria-label="Páginas dos atendimentos" className="mt-4 flex flex-wrap gap-3 text-sm font-semibold">
          {historyPage>1 && <Link href={"/corrector/monitoria?historyPage="+(historyPage-1)+"#atendimentos-recentes"} className="rounded-lg border bg-white px-4 py-2">Mais recentes</Link>}
          {history.length>20 && <Link href={"/corrector/monitoria?historyPage="+(historyPage+1)+"#atendimentos-recentes"} className="rounded-lg border bg-white px-4 py-2">Atendimentos anteriores</Link>}
        </nav>}
      </section>

      <section className="mt-10">
        <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-xl font-semibold text-[#174638]">Alunos que reservaram</h2><p className="mt-1 text-sm text-[#68756d]">Identificação e controle das sessões futuras.</p></div><span className="rounded-full bg-[#e7f1e9] px-3 py-1 text-xs font-semibold text-[#315e49]">{booked.length} reserva(s)</span></div>
        {booked.length === 0 ? <p className="mt-4 rounded-xl border border-dashed border-[#cbd8cd] bg-white p-6 text-sm text-[#68756d]">Nenhum aluno reservou seus horários nos próximos 60 dias.</p> :
          <div className="mt-4 space-y-3">{booked.map(slot => <article key={slot.id} className="rounded-2xl border border-[#dce5dc] bg-white p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><p className="text-xs font-semibold uppercase tracking-wider text-[#668173]">Aluno</p><h3 className="mt-1 text-lg font-semibold text-[#174638]">{slot.student_name || "Aluno sem nome cadastrado"}</h3><p className="mt-2 text-sm capitalize text-[#68756d]">{dateLabel(slot.starts_at)}</p></div>
              <span className={slot.corrector_confirmed_at ? "rounded-full bg-[#e7f1e9] px-3 py-1 text-xs font-semibold text-[#315e49]" : "rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800"}>{slot.corrector_confirmed_at ? "Disponibilidade confirmada" : "Aguardando sua confirmação"}</span>
            </div>
            <MonitoringIntakeSummary intake={intakeBySlot.get(slot.id)}/>
            <div className="mt-4 flex flex-wrap gap-2">{pdfs.get(slot.id)?<a href={pdfs.get(slot.id)!} className="rounded-lg border border-[#dce4dc] px-4 py-2.5 text-sm font-semibold">Baixar redação PDF</a>:<span className="text-xs text-[#68756d]">Sem PDF disponível</span>}{slot.booked_by?<StartSession studentId={slot.booked_by} service="essay" bookingId={slot.id} meeting={room?.meeting_url}/>:null}
              {!slot.corrector_confirmed_at ? <form action={confirmMonitoringBooking}><input type="hidden" name="slot_id" value={slot.id}/><button className="rounded-lg bg-[#174638] px-4 py-2.5 text-sm font-semibold text-white">Confirmar que estarei disponível</button></form> : null}
              <form action={cancelMonitoringBooking} className="flex flex-wrap gap-2"><input type="hidden" name="slot_id" value={slot.id}/><input name="reason" defaultValue="Cancelada pelo monitor" aria-label="Motivo do cancelamento" className="min-w-48 rounded-lg border border-[#dce4dc] px-3 py-2 text-sm"/><button className="rounded-lg border border-red-200 px-4 py-2.5 text-sm font-semibold text-red-700">Cancelar atendimento</button></form>
            </div>
            <form action={sendMonitoringMessage} className="mt-4 rounded-xl bg-[#f7f9f6] p-4">
              <input type="hidden" name="slot_id" value={slot.id}/>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#668173]">Mensagem privada para o aluno</label>
              <textarea name="message" required maxLength={1000} rows={2} placeholder="Ex.: Olá! Confirmo nosso atendimento. Se precisar alterar algo, me avise por aqui." className="mt-2 w-full rounded-lg border border-[#dce4dc] bg-white px-3 py-2 text-sm text-[#20382d]"/>
              <button className="mt-2 rounded-lg border border-[#b9cbbd] px-4 py-2 text-sm font-semibold text-[#315e49]">Enviar mensagem ao aluno</button>
              <p className="mt-1 text-xs text-[#879187]">A mensagem ficará na conversa do aluno. Ele receberá um aviso por e-mail.</p>
            </form>
          </article>)}</div>}
      </section>

      <section className="mt-10"><h2 className="text-xl font-semibold text-[#174638]">Horários sem reserva</h2><p className="mt-1 text-sm text-[#68756d]">Estes são os horários que você liberou e que ainda aguardam um aluno.</p>
        {available.length === 0 ? <p className="mt-4 text-sm text-[#68756d]">Você não tem horários livres aguardando reserva.</p> : <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{available.map(slot=><article key={slot.id} className="rounded-xl border border-[#e1e7df] bg-white p-4"><p className="font-semibold capitalize text-[#174638]">{dateLabel(slot.starts_at)}</p><p className="mt-2 text-xs text-[#68756d]">Aguardando agendamento de aluno.</p></article>)}</div>}
      </section>

      {cancelled.length ? <section className="mt-10"><h2 className="text-xl font-semibold text-[#174638]">Histórico de cancelamentos</h2><div className="mt-4 space-y-2">{cancelled.map(slot=><article key={slot.id} className="rounded-xl border border-[#e1e7df] bg-white p-4"><p className="font-medium capitalize text-[#174638]">{dateLabel(slot.starts_at)}</p><p className="mt-1 text-sm text-[#68756d]">Aluno: {slot.student_name || "Não identificado"} · {slot.cancellation_reason || "Cancelada"}</p></article>)}</div></section> : null}

      <section className="mt-12 border-t border-[#dce5dc] pt-9"><h2 className="text-xl font-semibold text-[#174638]">Disponibilidade da agenda</h2><p className="mt-1 text-sm text-[#68756d]">Clique nos blocos para abrir ou retirar horários de 30 minutos. Horários reservados são gerenciados na seção de alunos acima.</p><AgendaOverview/><MonitoringCalendar /></section>
    </div>
  </main>;
}
