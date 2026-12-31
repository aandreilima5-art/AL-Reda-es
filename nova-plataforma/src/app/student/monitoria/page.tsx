import {getPartnerMember} from "@/lib/partnerships/server";
import { getRequestRoleProfile } from "@/lib/workspace-context";
import Link from "next/link";
import MeetingButton from "@/components/pedagogy/meeting-button";
import BookingControls from "@/components/pedagogy/booking-controls";
import { redirect } from "next/navigation";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";
import MonitoringBookingForm,{MonitoringPdfForm} from "./booking-form";
import MonitoringIntakeSummary from "@/components/pedagogy/monitoring-intake-summary";
import type {MonitoringIntake} from "@/lib/pedagogy/monitoring-intake";

function formatDate(value: string) {
  return new Date(value).toLocaleString("pt-BR", {
    timeZone: "America/Recife", weekday: "long", day: "2-digit",
    month: "long", hour: "2-digit", minute: "2-digit"
  });
}

export default async function StudentMonitoringPage({searchParams}:{searchParams:Promise<{booked?:string}>}) {
  const params=await searchParams;
  const supabase = await createSupabaseServerClient();
  const user=await getRequestUser();
  if (!user) redirect("/login");
  const profile=await getRequestRoleProfile(user.id);
  if (profile?.role !== "student") redirect("/");
  const partner=await getPartnerMember(user.id);
  const home=partner?"/parceria":"/student";
  const [slotsResult, balancesResult, limitResult,modelsResult] = await Promise.all([
    supabase.rpc("list_student_monitoring_slots"),
    supabase.rpc("student_credit_balances"),
    supabase.from("monitoring_credit_transactions")
      .select("amount_delta").eq("student_id", user.id),
    supabase.from("essay_rubrics").select("id,title,max_score,rubric_criteria!inner(id)").eq("is_active",true).order("title")
  ]);
  type MonitoringSlot = { id: string; starts_at: string; ends_at: string; status: string; booked_by: string | null; corrector_name: string };
  const slots: MonitoringSlot[] = (slotsResult.data || []) as MonitoringSlot[];
  const available = slots.filter(slot => slot.status === "available");
  const booked = slots.filter(slot => slot.status === "booked" && slot.booked_by === user.id);
  const {data:intakes,error:intakesError}=booked.length?await supabase.rpc("list_essay_monitoring_intakes",{target_slots:booked.map(s=>s.id)}):{data:[],error:null};
  const intakeBySlot=new Map(((intakes||[]) as MonitoringIntake[]).map((i:MonitoringIntake)=>[i.booking_id,i] as const));
  const balances=(balancesResult.data||[]) as {kind:string;balance:number|string}[];
  const totalBalance=Number(balances.find(b=>b.kind==="essay")?.balance??0);
  const monitoringBalance=Number(balances.find(b=>b.kind==="monitoring")?.balance??0);
  const monitoringLimitRemaining = (limitResult.data || []).reduce((sum, item) => sum + Number(item.amount_delta), 0);
  const canBook = !balancesResult.error && !limitResult.error && totalBalance > 0 && monitoringBalance > 0 && monitoringLimitRemaining > 0;
  return <main className="min-h-screen bg-[#f5f6f1] text-[#20382d]">
    <header className="border-b border-[#e1e7df] bg-white"><div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
      <Link href={home} className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#174638] text-sm font-semibold text-white">AM</span><span className="text-sm font-semibold text-[#174638]">Área do aluno</span></Link>
      <Link href={home} className="text-sm font-medium text-[#547365]">Voltar ao painel</Link>
    </div></header>
    <div className="mx-auto max-w-6xl px-6 py-10">
      <div data-rsa-page-title="cluster"><p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#668173]">Acompanhamento individual</p>
      <h1 className="mt-2 text-3xl font-semibold text-[#173f33]">Agendar monitoria de redação</h1><Link href={partner?"/parceria":"/student/historico#redacoes"} className="mt-3 inline-block rounded-lg border border-[#477763]/30 px-4 py-2 text-sm font-semibold text-[#477763]">Ver minhas devolutivas e notas</Link>
      <p className="mt-2 text-sm">Cada agendamento, de qualquer tipo, consome 1 crédito de correção de redação e 1 de monitoria. <Link href={partner?"/parceria":"/student/planos-creditos"} className="underline">Consultar planos e créditos</Link>.</p></div>
      {!balancesResult.error&&<div className="mt-5 grid grid-cols-2 gap-3 max-w-lg"><div className="rounded-xl border border-[#dce5dc] bg-white p-4"><p className="text-sm">Créditos de correção</p><p className="text-2xl font-bold tabular-nums">{totalBalance}</p></div><div className="rounded-xl border border-[#dce5dc] bg-white p-4"><p className="text-sm">Créditos de monitoria de redação</p><p className="text-2xl font-bold tabular-nums">{monitoringBalance}</p></div></div>}
      {params.booked==="1"&&<p role="status" className="mt-5 rounded-xl bg-green-50 p-4 text-sm text-green-800">Monitoria agendada. Foi utilizado 1 crédito de correção e 1 crédito de monitoria. Confira os saldos acima e o extrato de créditos.</p>}
      {slotsResult.error || balancesResult.error || limitResult.error || intakesError ? <p className="mt-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">Não foi possível carregar a agenda e seus créditos. Tente novamente mais tarde.</p> : null}
      <section className="mt-8">
        <h2 className="text-xl font-semibold text-[#174638]">Horários disponíveis</h2>
        {available.length === 0 ? <p className="mt-4 rounded-xl border border-dashed border-[#cbd8cd] bg-white p-6 text-sm text-[#68756d]">Ainda não há horários disponíveis. Volte mais tarde para consultar a agenda.</p> :
          <><MonitoringBookingForm slots={available.map(s=>({id:s.id,label:formatDate(s.starts_at)+" · "+s.corrector_name}))} models={modelsResult.data||[]} canBook={canBook} modelsError={!!modelsResult.error}/>
          {!canBook&&<p className="mt-2 text-sm text-[#9a5b35]">{balancesResult.error||limitResult.error?"Não foi possível verificar os créditos. Atualize a página.":totalBalance<1?"Você não possui créditos de correção de redação disponíveis.":monitoringBalance<1?"Você não possui créditos de monitoria de redação disponíveis.":"Você atingiu o limite de monitorias definido para sua conta."}</p>}</>}

      </section>
      <section id="minhas-monitorias" className="mt-10 scroll-mt-6">
        <h2 className="text-xl font-semibold text-[#174638]">Minha monitoria agendada</h2>
        {booked.length === 0 ? <p className="mt-4 text-sm text-[#68756d]">Você ainda não possui monitorias futuras agendadas.</p> :
          <div className="mt-4 space-y-3">{booked.map(slot => <div key={slot.id} className="rounded-xl border border-[#dce5dc] bg-white p-4"><p className="font-semibold capitalize text-[#174638]">{formatDate(slot.starts_at)}</p><p className="mt-1 text-xs text-[#68756d]">Monitor: {slot.corrector_name}</p><p className="mt-1 text-xs text-[#68756d]">Agendamento confirmado · 30 minutos</p><MonitoringIntakeSummary intake={intakeBySlot.get(slot.id)}/><MonitoringPdfForm slotId={slot.id} hasPdf={!!intakeBySlot.get(slot.id)?.has_pdf}/><MeetingButton service="essay" id={slot.id}/><BookingControls service="essay" id={slot.id} options={available.map(s=>({value:s.id,label:formatDate(s.starts_at)+" · "+s.corrector_name}))}/></div>)}</div>}
      </section>
    </div>
  </main>;
}

