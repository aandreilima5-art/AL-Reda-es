import {getPublicDesign} from "@/lib/platform-design-server";
import {correctionBusinessDays} from "@/lib/platform-design";
import {BrandImage} from "@/components/design-provider";
import {APPLICATION_BRANDS} from "@/lib/application-brand";
import Link from "next/link";
import {getWorkspaceContext} from "@/lib/workspace-context";
import {loadAuthorizedEssaySenderNames} from "@/lib/essay-sender-names";
import {EssayCancellationControl} from "@/components/essay-cancellation-controls";
import { redirect } from "next/navigation";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";
import { ProfessionalAreaSwitcher } from "@/components/professional-area-switcher";
import { claimEssay } from "./actions";
import { QueueRefresh, ClaimButton } from "./queue-controls";

type Assignment = {
  id: string;
  assigned_at: string;
  essays: {
    id: string;
    title: string;
    submitted_at: string | null;
    course_id: string | null;
    status: string;
  } | null;
};

type QueueEssay = { essay_id:string; title:string; submitted_at:string; course_title:string|null; total_count:number };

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

function dateLabel(value: string) {
  return new Date(value).toLocaleString("pt-BR", {
    timeZone: "America/Recife",
    weekday: "short",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function localDateParts(value: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Recife", year: "numeric", month: "2-digit", day: "2-digit"
  }).formatToParts(new Date(value));
  const part = (type: string) => parts.find(item => item.type === type)?.value || "0";
  return { year: Number(part("year")), month: Number(part("month")), day: Number(part("day")) };
}

function businessDaysWaiting(receivedAt: string, now: Date) {
  const start = localDateParts(receivedAt);
  const end = localDateParts(now.toISOString());
  const cursor = new Date(Date.UTC(start.year, start.month - 1, start.day));
  const last = new Date(Date.UTC(end.year, end.month - 1, end.day));
  let days = 0;
  cursor.setUTCDate(cursor.getUTCDate() + 1);
  while (cursor <= last) {
    const weekday = cursor.getUTCDay();
    if (weekday !== 0 && weekday !== 6) days += 1;
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return days;
}

function deadlineInfo(receivedAt: string, now: Date, days:number) {
  const elapsed = businessDaysWaiting(receivedAt, now);
  const remaining = days - elapsed;
  if (remaining <= 0) return { elapsed, remaining, label: elapsed === days ? "Prazo termina hoje" : `Atrasada há ${elapsed - days} dia(s) útil(eis)`, tone: "red" as const };
  if (remaining === 1) return { elapsed, remaining, label: "1 dia útil restante", tone: "yellow" as const };
  return { elapsed, remaining, label: `${remaining} dias úteis restantes`, tone: "green" as const };
}


export default async function CorrectorDashboardPage({searchParams}:{searchParams:Promise<{queue?:string}>}) {
  const params=await searchParams;
  const supabase = await createSupabaseServerClient();
  const user=await getRequestUser();
  if (!user) redirect("/login");

  const access=await getWorkspaceContext(user.id);
  if(!access.hasProfile||!access.corrector)redirect("/");
  const profile={role:access.role,full_name:access.name};
  const correctorAccess={is_available:access.correctorAvailable};
  const accompanimentAccess={is_enabled:access.monitor};

  const {design}=await getPublicDesign();const deadlineDays=correctionBusinessDays(design.redacao);
  const now = new Date();
  const rangeStart = new Date(now);
  rangeStart.setHours(0, 0, 0, 0);
  const rangeEnd = new Date(rangeStart);
  rangeEnd.setDate(rangeEnd.getDate() + 14);

  const [{ data: rows, error: assignmentsError }, { count: completedCount, error: completedError }, { data: rawSlots, error: slotsError }, {data:queueRows,error:queueError},{data:requests}] = await Promise.all([
    supabase.from("essay_assignments")
      .select("id,assigned_at,essays!inner(id,title,submitted_at)")
      .eq("corrector_id", user.id).eq("status", "active").order("assigned_at", { ascending: true }),
    supabase.from("essay_corrections").select("id", { count: "exact", head: true })
      .eq("corrector_id", user.id).eq("status", "completed"),
    supabase.rpc("list_corrector_monitoring_slots", {
      range_start: rangeStart.toISOString(),
      range_end: rangeEnd.toISOString()
    }),
    supabase.rpc("list_shared_essay_queue"),
    supabase.from("essay_cancellation_requests").select("id,essay_id,essay_title,status,reason,decision_reason,requested_at,requested_by,decided_by,decided_at").or(`requested_by.eq.${user.id},decided_by.eq.${user.id},status.eq.pending`).order("requested_at",{ascending:false}).limit(100)
  ]);

  const assignments = ((rows || []) as unknown as Assignment[])
    .filter(assignment => assignment.essays)
    .sort((a, b) => new Date(a.essays!.submitted_at || a.assigned_at).getTime() - new Date(b.essays!.submitted_at || b.assigned_at).getTime());
  const pendingIds=new Set((requests||[]).filter(r=>r.status==="pending").map(r=>r.essay_id));
  const myRequests=(requests||[]).filter(r=>r.requested_by===user.id||r.decided_by===user.id);
  const queue=(queueRows||[]) as QueueEssay[];
  const senderNames = await loadAuthorizedEssaySenderNames([...queue.map(item=>item.essay_id), ...assignments.map(item=>item.essays!.id), ...myRequests.map(item=>item.essay_id)]);
  const queueTotal=Number(queue[0]?.total_count||0);
  const slots = (rawSlots || []) as ManagedSlot[];
  const booked = slots.filter(slot => slot.status === "booked" && new Date(slot.starts_at) >= now);
  const available = slots.filter(slot => slot.status === "available" && new Date(slot.starts_at) >= now);
  const todayKey = now.toLocaleDateString("pt-BR", { timeZone: "America/Recife" });
  const todayBookings = booked.filter(slot =>
    new Date(slot.starts_at).toLocaleDateString("pt-BR", { timeZone: "America/Recife" }) === todayKey
  );
  const nextBookings = booked.slice(0, 4);
  const unconfirmed = booked.filter(slot => !slot.corrector_confirmed_at);
  const name = profile.full_name?.trim() || "Corretor";

  return (
    <main className="min-h-screen bg-[#f5f6f1] text-[#20382d]">
      <QueueRefresh/>
      <header className="border-b border-[#e1e7df] bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-5">
          <Link href="/corrector" className="flex items-center gap-3">
            <BrandImage brand="redacao" alt={APPLICATION_BRANDS.redacao.name} className="h-10 w-10 rounded-full object-contain ring-1 ring-white/20" />
            <span className="text-sm font-semibold text-[#174638]">Painel do corretor</span>
          </Link>
          <ProfessionalAreaSwitcher current="redacao" />
          <span className="text-sm text-[#68756d]">{name}</span>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-6 py-8">
        <div data-rsa-page-title="group" className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#668173]">Visão geral da operação</p>
            <h1 className="mt-2 text-3xl font-semibold text-[#173f33]">Olá, {name.split(" ")[0]}.</h1>
            <p className="mt-2 text-sm text-[#68756d]">Aqui está o que exige sua atenção agora.</p>
          </div>
          <p className="text-sm capitalize text-[#68756d]">{now.toLocaleDateString("pt-BR", { timeZone: "America/Recife", weekday: "long", day: "2-digit", month: "long" })}</p>
        </div>

        <section className="mt-7 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <article className="rounded-2xl border border-[#dce5dc] bg-white p-5">
            <div className="flex items-center justify-between gap-2"><p className="text-sm text-[#68756d]">Fila geral de redações</p><span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800">Ação</span></div>
            <p className="mt-3 text-4xl font-semibold tabular-nums text-[#174638]">{queueError?"—":queueTotal}</p>
            <p className="mt-1 text-xs text-[#879187]">Disponíveis para a equipe assumir.</p>
            <a href="#fila-geral" className="mt-4 inline-flex text-sm font-semibold text-[#26745a]">Ver redações →</a>
          </article>
          <article className="rounded-2xl border border-[#dce5dc] bg-white p-5">
            <p className="text-sm text-[#68756d]">Monitorias agendadas</p>
            <p className="mt-3 text-4xl font-semibold tabular-nums text-[#174638]">{booked.length}</p>
            <p className="mt-1 text-xs text-[#879187]">Próximos 14 dias.</p>
            <Link href="/corrector/monitoria" className="mt-4 inline-flex text-sm font-semibold text-[#26745a]">Ver agenda →</Link>
          </article>
          <article className="rounded-2xl border border-[#dce5dc] bg-white p-5">
            <p className="text-sm text-[#68756d]">Horários livres</p>
            <p className="mt-3 text-4xl font-semibold tabular-nums text-[#174638]">{available.length}</p>
            <p className="mt-1 text-xs text-[#879187]">Vagas abertas para alunos.</p>
            <Link href="/corrector/monitoria" className="mt-4 inline-flex text-sm font-semibold text-[#26745a]">Gerenciar horários →</Link>
          </article>
          <article className="rounded-2xl border border-[#dce5dc] bg-white p-5">
            <p className="text-sm text-[#68756d]">Correções concluídas</p>
            <p className="mt-3 text-4xl font-semibold tabular-nums text-[#174638]">{completedCount ?? 0}</p>
            <p className="mt-1 text-xs text-[#879187]">Total registrado na plataforma.</p>
            <span className="mt-4 inline-flex text-sm text-[#879187]">Seu histórico</span>
          </article>
        </section>

        <section id="fila-geral" className="mt-7 scroll-mt-6 rounded-2xl border border-[#dce5dc] bg-white p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><h2 className="text-xl font-semibold text-[#174638]">Fila geral de correções</h2><p className="mt-1 text-sm text-[#68756d]">Redações mais antigas primeiro · Prazo de {deadlineDays} dia(s) útil(eis)</p></div>
            <span className="rounded-full bg-[#e7f1e9] px-3 py-1 text-xs font-semibold text-[#315e49]">{queueError?"—":queueTotal} disponível(is)</span>
          </div>
          {params.queue==="unavailable"&&<p role="status" className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">Não foi possível assumir a redação. Ela pode já ter sido assumida por outro corretor ou seu perfil pode estar indisponível.</p>}
          {!correctorAccess.is_available&&<p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">Seu perfil está indisponível para assumir novas redações. Você ainda pode concluir as que já assumiu.</p>}
          {queueError?<p className="mt-4 rounded-xl bg-red-50 p-4 text-sm text-red-700">Não foi possível carregar a fila geral. Atualize a página.</p>:queue.length===0?<p className="mt-4 rounded-xl border border-dashed border-[#cbd8cd] p-5 text-sm text-[#68756d]">Nenhuma redação disponível no momento.</p>:
          <div className="mt-4 divide-y divide-[#e1e7df]">{queue.map(item=>{
            const deadline=deadlineInfo(item.submitted_at,now,deadlineDays);
            const tone=deadline.tone==="red"?"bg-red-50 text-red-800":deadline.tone==="yellow"?"bg-amber-50 text-amber-800":"bg-emerald-50 text-emerald-800";
            return <article key={item.essay_id} className="flex flex-wrap items-center justify-between gap-3 py-4">
              <div className="min-w-0 flex-1"><h3 className="break-words text-sm font-semibold text-[#174638]">{item.title}</h3><p className="mt-1 text-sm font-medium text-[#315e49]">Aluno: {senderNames.get(item.essay_id)||"Nome indisponível"}</p><p className="mt-1 text-xs text-[#68756d]">{item.course_title||"Redação avulsa"} · {dateLabel(item.submitted_at)}</p></div>
              <span className={`rounded-lg px-3 py-2 text-xs font-semibold ${tone}`}>{deadline.label}</span>
              <form action={claimEssay}><input type="hidden" name="essay_id" value={item.essay_id}/><ClaimButton disabled={!correctorAccess.is_available}/></form><EssayCancellationControl essayId={item.essay_id} admin={profile.role==="admin"}/>
            </article>;
          })}</div>}
          {queueTotal>queue.length&&<p className="mt-3 text-xs text-[#68756d]">Mostrando as {queue.length} redações mais antigas de {queueTotal}.</p>}
          <p className="mt-3 text-xs text-[#879187]">Ao assumir uma redação, ela sai da fila geral e fica na sua fila de correções.</p>
        </section>

        {profile.role==="admin"&&<div className="rsa-work-panel mt-5 rounded-xl border p-4"><Link href="/admin/redacoes#cancelamentos" className="text-sm font-semibold text-[var(--rsa-link)] underline">Histórico geral de cancelamentos →</Link></div>}
        <details open={myRequests.some(r=>r.status==="pending")} className="rsa-work-panel mt-5 rounded-xl border p-4 text-[var(--rsa-text)]">
          <summary className="cursor-pointer font-semibold">Meu histórico de cancelamentos ({myRequests.length})</summary>
          <div className="mt-3 space-y-2">{!myRequests.length&&<p className="text-sm text-[var(--rsa-muted)]">Nenhum cancelamento registrado.</p>}{myRequests.map(r=><div key={r.id} className="rounded-lg border border-[var(--rsa-line)] p-3 text-sm">
            <p className="font-medium">{r.essay_title} · {r.status==="approved"?"Cancelada · crédito devolvido":r.status==="rejected"?"Recusada":"Solicitação anterior pendente"}</p>
            <p className="text-xs text-[var(--rsa-muted)]">Aluno: {senderNames.get(r.essay_id)||"Nome indisponível"} · {dateLabel(r.decided_at||r.requested_at)}</p>
            <p className="mt-1 text-xs">Justificativa: {r.decision_reason||r.reason}</p>
            {r.status==="pending"&&<div className="mt-2"><EssayCancellationControl essayId={r.essay_id} pending/></div>}
          </div>)}</div>
        </details>
        <section className="mt-6 grid gap-5 lg:grid-cols-[1.4fr_1fr]">
          <article className="rounded-2xl border border-[#dce5dc] bg-white p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div><h2 className="text-lg font-semibold text-[#174638]">Próximos atendimentos</h2><p className="mt-1 text-sm text-[#68756d]">Sua agenda dos próximos dias.</p></div>
              <Link href="/corrector/monitoria" className="text-sm font-semibold text-[#26745a]">Abrir central →</Link>
            </div>
            {slotsError ? <p className="mt-5 rounded-xl bg-amber-50 p-4 text-sm text-amber-800">Não foi possível carregar a agenda agora.</p> :
              nextBookings.length === 0 ? <div className="mt-5 rounded-xl border border-dashed border-[#cbd8cd] bg-[#fafbf8] p-5"><p className="font-medium text-[#315e49]">Nenhuma monitoria agendada.</p><p className="mt-1 text-sm text-[#68756d]">Quando um aluno reservar um horário, o atendimento aparecerá aqui com o nome e a data.</p><Link href="/corrector/monitoria" className="mt-3 inline-flex text-sm font-semibold text-[#26745a]">Disponibilizar horários →</Link></div> :
              <div className="mt-4 divide-y divide-[#edf0eb]">{nextBookings.map(slot => <div key={slot.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p className="font-semibold text-[#174638]">{slot.student_name || "Aluno sem nome cadastrado"}</p><p className="mt-1 text-sm capitalize text-[#68756d]">{dateLabel(slot.starts_at)}</p></div><span className={slot.corrector_confirmed_at ? "rounded-full bg-[#e7f1e9] px-3 py-1 text-xs font-semibold text-[#315e49]" : "rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800"}>{slot.corrector_confirmed_at ? "Confirmada" : "Confirmar"}</span></div>)}</div>}
          </article>

          <article className="rounded-2xl border border-[#dce5dc] bg-[#edf4ee] p-6">
            <h2 className="text-lg font-semibold text-[#174638]">O que precisa de atenção</h2>
            <div className="mt-4 space-y-3">
              <div className="flex items-center justify-between gap-3 rounded-xl bg-white/80 p-4"><div><p className="text-sm font-medium text-[#315e49]">Monitorias para confirmar</p><p className="mt-1 text-xs text-[#68756d]">Alunos aguardando sua confirmação.</p></div><strong className="text-2xl tabular-nums text-[#174638]">{unconfirmed.length}</strong></div>
              <div className="flex items-center justify-between gap-3 rounded-xl bg-white/80 p-4"><div><p className="text-sm font-medium text-[#315e49]">Atendimentos hoje</p><p className="mt-1 text-xs text-[#68756d]">Reservas marcadas para hoje.</p></div><strong className="text-2xl tabular-nums text-[#174638]">{todayBookings.length}</strong></div>
              <div className="flex items-center justify-between gap-3 rounded-xl bg-white/80 p-4"><div><p className="text-sm font-medium text-[#315e49]">Correções pendentes</p><p className="mt-1 text-xs text-[#68756d]">Redações na sua fila.</p></div><strong className="text-2xl tabular-nums text-[#174638]">{assignments.length}</strong></div>
            </div>
            <Link href="/corrector/monitoria" className="mt-4 inline-flex rounded-xl bg-[#174638] px-4 py-3 text-sm font-semibold text-white">Resolver pendências →</Link>
          </article>
        </section>

        <section className="mt-8 grid gap-4 md:grid-cols-2">
          <Link href="#fila-correcoes" className="group rounded-2xl border border-[#dce5dc] bg-white p-5 transition hover:border-[#8eae98]">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#668173]">Frente 01</p><h2 className="mt-2 text-xl font-semibold text-[#174638]">Correção de redações</h2>
            <p className="mt-2 text-sm leading-6 text-[#68756d]">Assuma redações na fila geral e acompanhe as que estão sob sua responsabilidade.</p>
            <span className="mt-4 inline-flex text-sm font-semibold text-[#26745a]">Minhas correções ({assignments.length}) →</span>
          </Link>
          <Link href="/corrector/monitoria" className="group rounded-2xl border border-[#dce5dc] bg-white p-5 transition hover:border-[#8eae98]">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#668173]">Frente 02</p><h2 className="mt-2 text-xl font-semibold text-[#174638]">Monitoria de redação</h2>
            <p className="mt-2 text-sm leading-6 text-[#68756d]">Veja alunos agendados, confirme sessões, envie mensagens e gerencie seus horários.</p>
            <span className="mt-4 inline-flex text-sm font-semibold text-[#26745a]">Abrir central ({booked.length} agendada(s)) →</span>
          </Link>
        </section>

        <section id="fila-correcoes" className="mt-9">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div><h2 className="text-xl font-semibold text-[#174638]">Minhas correções</h2><p className="mt-1 text-sm text-[#68756d]">Ordenada automaticamente: redações mais antigas primeiro. Prazo máximo: {deadlineDays} dia(s) útil(eis).</p></div>
            <span className="rounded-full bg-[#e7f1e9] px-3 py-1 text-xs font-semibold text-[#315e49]">{assignments.length} pendente(s)</span>
          </div>
          <div className="mt-4 flex flex-wrap gap-3 text-xs text-[#68756d]">
            <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-emerald-500"/>No prazo</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-amber-400"/>Atenção: último dia</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-red-500"/>Prazo vencendo/vencido</span>
          </div>
          {assignmentsError ? <p className="mt-4 rounded-xl bg-red-50 p-4 text-sm text-red-700">Não foi possível carregar a fila: {assignmentsError.message}</p> :
            assignments.length === 0 ? <p className="mt-4 rounded-xl border border-dashed border-[#cbd8cd] bg-white p-8 text-sm text-[#68756d]">Você ainda não tem redações atribuídas. Assuma uma na fila geral acima.</p> :
            <div className="mt-4 space-y-3">{assignments.map(assignment => {
              const receivedAt = assignment.essays!.submitted_at || assignment.assigned_at;
              const deadline = deadlineInfo(receivedAt, now,deadlineDays);
              const toneClass = deadline.tone === "red"
                ? "border-red-200 bg-red-50 text-red-800"
                : deadline.tone === "yellow"
                  ? "border-amber-200 bg-amber-50 text-amber-800"
                  : "border-emerald-200 bg-emerald-50 text-emerald-800";
              const dotClass = deadline.tone === "red" ? "bg-red-500" : deadline.tone === "yellow" ? "bg-amber-400" : "bg-emerald-500";
              return <article key={assignment.id} className={`flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-5 ${deadline.tone === "red" ? "border-red-200 bg-white" : deadline.tone === "yellow" ? "border-amber-200 bg-white" : "border-[#e1e7df] bg-white"}`}>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2"><span className={`h-2.5 w-2.5 rounded-full ${dotClass}`}/><h3 className="font-semibold text-[#174638]">{assignment.essays!.title}</h3></div>
                  <p className="mt-1 text-sm font-medium text-[#315e49]">Aluno: {senderNames.get(assignment.essays!.id)||"Nome indisponível"}</p>
                  <p className="mt-1 text-xs text-[#7b887f]">Enviada em {new Date(receivedAt).toLocaleString("pt-BR", { timeZone: "America/Recife" })}</p>
                  <p className="mt-2 text-xs text-[#68756d]">Aguardando há {deadline.elapsed} dia(s) útil(eis) · Ordem de prioridade {assignments.indexOf(assignment) + 1}</p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <span className={`rounded-xl border px-3 py-2 text-xs font-semibold ${toneClass}`}>{deadline.label}</span>
                  {!pendingIds.has(assignment.essays!.id)&&<Link href={`/corrector/redacoes/${assignment.id}`} className="rounded-xl bg-[#174638] px-4 py-2.5 text-sm font-semibold text-white">Corrigir agora</Link>}<EssayCancellationControl essayId={assignment.essays!.id} admin={profile.role==="admin"} pending={pendingIds.has(assignment.essays!.id)}/>
                </div>
              </article>;
            })}</div>}
        </section>

        <div className="mt-8 flex flex-wrap gap-3">
          {profile.role === "mentor" ? <Link href="/mentor" className="inline-flex rounded-xl border border-[#b9cbbd] px-4 py-3 text-sm font-semibold text-[#315e49]">Área de mentor →</Link> : null}
          {accompanimentAccess?.is_enabled ? <Link href="/acompanhamento-monitor" className="inline-flex rounded-xl border border-[#b9cbbd] px-4 py-3 text-sm font-semibold text-[#315e49]">Agenda de simulados →</Link> : null}
        </div>
      </div>
    </main>
  );
}
