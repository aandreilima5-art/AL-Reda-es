import AgendaOverview from "@/components/agenda/agenda-overview";
import {OutcomeBar,chartPanel} from "@/components/analytics/performance";
import Link from "next/link";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
import { CalendarDays, ChevronLeft, ChevronRight, ClipboardCheck, Clock3, FileText, History, ListChecks, Search, Video } from "lucide-react";
import StartSession from "@/components/pedagogy/start-session";
import DisclosureSection from "@/components/pedagogy/disclosure-section";
import { redirect } from "next/navigation";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";
import { bookingDate, bookingGroup, matchesStudent, organizeBookings, studentName, type MonitorBooking } from "@/lib/simulado-monitor-dashboard";
import AccompanimentCalendar from "./calendar";
import { FeedbackForm, MeetingForm } from "./booking-forms";

const root = "/acompanhamento-monitor";
const secondary = "inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--rsa-line)] bg-[var(--rsa-surface)] px-4 py-2.5 text-sm font-semibold hover:bg-[var(--rsa-accent-soft)]";
const primary = "rsa-action inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold";
const bookingFields = "id,student_id,status,student_notes,monitor_feedback,score,simulado_path,corrected_file_path,created_at,profiles!accompaniment_bookings_student_id_fkey(full_name),accompaniment_availability_slots(starts_at,ends_at)";
const labels = {
  pending: ["Registro pendente", "bg-amber-50"],
  upcoming: ["Agendado", "bg-[var(--rsa-accent-soft)] text-[var(--rsa-link)]"],
  completed: ["Concluído", "bg-green-50"],
  cancelled: ["Cancelado", "bg-[var(--rsa-surface-2)] text-[var(--rsa-muted)]"],
} as const;
type Params = { tab?: string; q?: string; status?: string; page?: string };
type BookingFiles = { original: string | null; corrected: string | null };
function href(params: Params) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => { if (value) query.set(key, value); });
  return root + (query.size ? "?" + query.toString() : "");
}

function Status({booking, now}: {booking: MonitorBooking; now: number}) {
  const [label, styling] = labels[bookingGroup(booking, now)];
  return <span className={"inline-flex shrink-0 rounded-md px-2.5 py-1 text-xs font-semibold " + styling}>{label}</span>;
}

function BookingContent({booking: b, files, meeting, room, canConfigure, hasDiagnostic}: {
  booking: MonitorBooking; files: BookingFiles; meeting?: string; room?: string | null; canConfigure: boolean; hasDiagnostic: boolean;
}) {
  const scheduled = b.status === "scheduled";
  return <div className="space-y-3">
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
      {b.simulado_path ? files.original ? <a href={files.original} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 font-semibold text-[var(--rsa-link)] underline underline-offset-2"><FileText size={15}/> Simulado enviado</a> : <span className="text-[var(--rsa-muted)]">Arquivo enviado · link indisponível</span> : <span className="flex items-center gap-1.5 text-[var(--rsa-muted)]"><FileText size={15}/> Sem arquivo anexado</span>}
      {b.corrected_file_path && (files.corrected ? <a href={files.corrected} target="_blank" rel="noreferrer" className="font-semibold text-[var(--rsa-link)] underline underline-offset-2">Arquivo corrigido</a> : <span className="text-[var(--rsa-muted)]">Arquivo corrigido registrado</span>)}
      {b.score !== null && <span className="font-semibold">Nota: {b.score}/1000</span>}
      {hasDiagnostic && <span className="flex items-center gap-1.5 text-[var(--rsa-success)]"><ClipboardCheck size={16}/> Diagnóstico registrado</span>}
    </div>
    {b.student_notes && <div className="rounded-xl border border-[var(--rsa-line)] bg-[var(--rsa-surface-2)] px-3.5 py-3 text-sm"><p className="text-xs font-semibold text-[var(--rsa-muted)]">Observações do aluno</p><p className="mt-1 whitespace-pre-wrap break-words">{b.student_notes}</p></div>}
    {b.status !== "cancelled" && <>
      <div className="flex flex-wrap items-center gap-2">
        <Link href={root + "/correcao/" + b.id} className={primary}><ClipboardCheck size={17}/>{hasDiagnostic || !scheduled ? "Abrir correção e diagnóstico" : "Corrigir simulado"}</Link>
        <StartSession studentId={b.student_id} service="simulado" bookingId={b.id} meeting={scheduled ? meeting || room : undefined} compact />
      </div>
      <FeedbackForm id={b.id} score={b.score} feedback={b.monitor_feedback} correctedFile={!!b.corrected_file_path} correctedUrl={files.corrected} completed={!scheduled}/>
      {scheduled && canConfigure && <MeetingForm id={b.id} meeting={meeting || ""} hasDefault={!!room}/>}
    </>}
    {b.status === "cancelled" && b.monitor_feedback && <div className="rounded-xl bg-[var(--rsa-surface-2)] p-3 text-sm whitespace-pre-wrap break-words">{b.monitor_feedback}</div>}
  </div>;
}

export default async function AccompanimentMonitorPage({searchParams}: {searchParams: Promise<Params>}) {
  const supabase = await createSupabaseServerClient();
  const user=await getRequestUser();
  if (!user) redirect("/login");
  const [{data: profile}, {data: access}] = await Promise.all([
    supabase.from("profiles").select("full_name").eq("id", user.id).single(),
    supabase.from("accompaniment_monitor_profiles").select("is_enabled").eq("profile_id", user.id).maybeSingle()
  ]);
  if (access?.is_enabled !== true) redirect("/");
  const {count:sheetCount}=await createSupabaseAdminClient().from("simulado_sheet_requests").select("id",{count:"exact",head:true}).eq("status","pending");
  const params = await searchParams;
  const tab = params.tab === "agenda" || params.tab === "historico" ? params.tab : "atendimentos";
  const now = Date.now();
  const search = typeof params.q === "string" ? params.q.slice(0,120) : "";
  const filter = params.status === "completed" || params.status === "cancelled" ? params.status : "";
  // Iterate through the monitor's own records to retain accurate counts and search
  // even after the default PostgREST 1000-record response limit.
  const bookings: MonitorBooking[] = [];
  let loadError = false;
  for (let start = 0; ; start += 500) {
    const {data, error} = await supabase.from("accompaniment_bookings")
      .select(bookingFields).eq("monitor_id", user.id).order("created_at", {ascending:false}).order("id")
      .range(start, start+499);
    if (error) { loadError = true; break; }
    bookings.push(...(data || []) as MonitorBooking[]);
    if (!data || data.length < 500) break;
  }
  const {pending, upcoming, history, completed} = organizeBookings(bookings, now);
  const filtered = history.filter(b => (!filter || b.status === filter) && matchesStudent(b, search));
  const pageSize = 12;
  const maxPage = Math.max(1, Math.ceil(filtered.length / pageSize));
  const requestedPage = Number(params.page);
  const page = Number.isSafeInteger(requestedPage) ? Math.max(1, Math.min(maxPage, requestedPage)) : 1;
  const visible = tab === "historico" ? filtered.slice((page-1)*pageSize, page*pageSize) : tab === "atendimentos" ? [...pending, ...upcoming] : [];
  const visibleIds = visible.map(b => b.id);
  const [meetingResult, roomResult, diagnostics] = await Promise.all([
    visibleIds.length ? supabase.from("simulado_meeting_links").select("booking_id,meeting_url").eq("monitor_id",user.id).in("booking_id",visibleIds) : Promise.resolve({data: [], error: null}),
    supabase.from("professional_meeting_rooms").select("meeting_url").eq("professional_id",user.id).eq("service","simulado").maybeSingle(),
    visibleIds.length ? supabase.from("simulado_diagnostics").select("booking_id").eq("monitor_id",user.id).in("booking_id",visibleIds) : Promise.resolve({data: [], error: null})
  ]);
  const meetingByBooking = new Map<string, string>((meetingResult.data || []).map(m=>[m.booking_id, m.meeting_url]));
  const diagnosed = new Set((diagnostics.data || []).map(d=>d.booking_id));
  const room = roomResult.data?.meeting_url;
  const sign = async (path: string | null) => {
    if (!path) return null;
    const {data} = await supabase.storage.from("simulado-acompanhamento").createSignedUrl(path,3600);
    return data?.signedUrl || null;
  };
  const fileUrls = new Map<string, BookingFiles>(await Promise.all(visible.map(async b=>[b.id, {original: await sign(b.simulado_path), corrected: await sign(b.corrected_file_path)}] as const)));

  const content = (b: MonitorBooking) => <BookingContent booking={b} files={fileUrls.get(b.id) || {original:null,corrected:null}} meeting={meetingByBooking.get(b.id)} room={room} hasDiagnostic={diagnosed.has(b.id)} canConfigure={!meetingResult.error}/>;
  const activeGroup = (title: string, rows: MonitorBooking[], empty: string) => <section className="space-y-3">
    <div className="flex items-center gap-2"><h2 className="text-lg font-semibold">{title}</h2><span className="rounded-md bg-[var(--rsa-surface-2)] px-2 py-0.5 text-xs font-semibold text-[var(--rsa-muted)]">{rows.length}</span></div>
    {!rows.length ? <div className="rsa-work-panel rounded-2xl border border-dashed p-5 text-sm text-[var(--rsa-muted)]">{empty}</div> : rows.map(b=><article key={b.id} className="rsa-work-panel min-w-0 space-y-4 rounded-2xl border p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0"><h3 className="break-words text-base font-semibold">{studentName(b)}</h3><p className="mt-1 flex items-center gap-1.5 text-xs text-[var(--rsa-muted)]"><CalendarDays size={14}/>{bookingDate(b)}</p></div><Status booking={b} now={now}/>
      </div>{content(b)}
    </article>)}
  </section>;

  return <main className="min-h-screen bg-[var(--rsa-bg)] px-4 py-7 text-[var(--rsa-text)] sm:px-7 sm:py-10">
    <div className="mx-auto max-w-6xl space-y-6">
      <header data-rsa-page-title="group" className="flex flex-wrap items-end justify-between gap-4">
        <div><p className="text-sm font-semibold text-[var(--rsa-link)]">Monitoria de simulados</p><h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Olá, {profile?.full_name?.trim().split(/\s+/)[0] || "monitor"}.</h1><p className="mt-2 text-sm text-[var(--rsa-muted)]">Confira cartões recebidos, acompanhe atendimentos e organize seus horários.</p></div>
        <div className="flex flex-wrap gap-2"><Link href={root+"/conferencias"} className={primary}><ClipboardCheck size={17}/> Cartões para conferir{sheetCount!==null&&sheetCount>0?" ("+sheetCount+")":""}</Link><Link href={root+"/provas"} className={secondary}><FileText size={17}/> Banco de provas</Link><Link href={href({tab:"agenda"})} className={secondary}><CalendarDays size={17}/> Gerenciar agenda</Link></div>
      </header>
      {loadError && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm">Não foi possível carregar todos os atendimentos. Atualize a página para tentar novamente.</p>}
      {!loadError && <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[
          {label:"Próximos atendimentos", value:upcoming.length, icon:CalendarDays},
          {label:"Registros pendentes", value:pending.length, icon:Clock3},
          {label:"Concluídos", value:completed.length, icon:ClipboardCheck},
        ].map(({label,value,icon:Icon})=><div key={label} className="rsa-work-panel flex items-center gap-3 rounded-2xl border p-4"><span className="rsa-study-item grid h-10 w-10 shrink-0 place-items-center rounded-xl"><Icon size={20}/></span><div><p className="text-xs font-medium text-[var(--rsa-muted)]">{label}</p><p className="mt-0.5 text-2xl font-bold tabular-nums">{value}</p></div></div>)}
      </div>}
      {!loadError&&<section className={chartPanel}><h2 className="mb-3 font-semibold">Fluxo dos meus atendimentos</h2><OutcomeBar label="Distribuição por situação" parts={[{label:"Próximos",value:upcoming.length,color:"action"},{label:"Registros pendentes",value:pending.length,color:"warn"},{label:"Concluídos",value:completed.length,color:"success"},{label:"Cancelados",value:history.filter(b=>b.status==="cancelled").length,color:"muted"}]}/><p className="mt-3 text-xs text-[var(--rsa-muted)]">{sheetCount===null?"Contagem de cartões indisponível":`${sheetCount} cartão(ões) pendentes na fila compartilhada de conferência.`}</p></section>}
      <nav aria-label="Seções de monitoria" className="flex flex-wrap items-center gap-1 rounded-xl border border-[var(--rsa-line)] bg-[var(--rsa-surface)] p-1">
        {([{id:"atendimentos",label:"Atendimentos",icon:ListChecks},{id:"agenda",label:"Agenda",icon:CalendarDays},{id:"historico",label:"Histórico",icon:History}] as const).map(({id,label,icon:Icon})=><Link key={id} href={href({tab:id === "atendimentos" ? undefined : id})} aria-current={tab===id?"page":undefined} className={"flex min-w-[100px] flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm font-semibold "+(tab===id?"rsa-action":"text-[var(--rsa-muted)] hover:bg-[var(--rsa-accent-soft)]")}><Icon size={17}/>{label}</Link>)}
      </nav>
      {tab==="agenda" ? <section className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-semibold">Disponibilidade semanal</h2><p className="mt-1 text-sm text-[var(--rsa-muted)]">Selecione os horários que deseja liberar e salve todos de uma vez.</p></div><Link href="/profissional/salas" className={secondary}><Video size={17}/> Configurar sala</Link></div><AgendaOverview/><AccompanimentCalendar/></section> :
      tab==="historico" ? <section className="space-y-4">
        <div><h2 className="text-xl font-semibold">Histórico de atendimentos</h2><p className="mt-1 text-sm text-[var(--rsa-muted)]">Consulte os registros concluídos ou cancelados.</p></div>
        <form action={root} method="get" className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="tab" value="historico"/>
          <label className="min-w-[150px] flex-1 text-xs font-semibold">Buscar aluno<input name="q" defaultValue={search} placeholder="Nome do aluno" maxLength={120} className="mt-1.5 block w-full rounded-lg border border-[var(--rsa-line)] bg-[var(--rsa-surface)] px-3 py-2.5 text-sm"/></label>
          <label className="text-xs font-semibold">Situação<select name="status" defaultValue={filter} className="mt-1.5 block rounded-lg border border-[var(--rsa-line)] bg-[var(--rsa-surface)] px-3 py-2.5 text-sm"><option value="">Todos</option><option value="completed">Concluídos</option><option value="cancelled">Cancelados</option></select></label>
          <button className={secondary}><Search size={16}/> Buscar</button>{(search||filter)&&<Link href={href({tab:"historico"})} className={secondary}>Limpar</Link>}
        </form>
        {!visible.length ? <div className="rsa-work-panel rounded-2xl border border-dashed p-6 text-sm text-[var(--rsa-muted)]">{search||filter?"Nenhum atendimento encontrado.":"Os atendimentos finalizados aparecerão aqui."}</div> :
          visible.map(b=><DisclosureSection key={b.id} title={studentName(b)} description={bookingDate(b) + (b.score!==null?" · Nota "+b.score:"")} accessory={<Status booking={b} now={now}/>} className="rsa-work-panel">{content(b)}</DisclosureSection>)}
        {maxPage>1 && <div className="flex items-center justify-between gap-2 text-xs text-[var(--rsa-muted)]"><span>{filtered.length} registros · Página {page} de {maxPage}</span><div className="flex gap-2">{page>1&&<Link aria-label="Página anterior" href={href({tab, q:search,status:filter,page:String(page-1)})} className={secondary}><ChevronLeft size={16}/></Link>}{page<maxPage&&<Link aria-label="Próxima página" href={href({tab,q:search,status:filter,page:String(page+1)})} className={secondary}><ChevronRight size={16}/></Link>}</div></div>}
      </section> :
      <div className="space-y-6">
        {activeGroup("Registros pendentes", pending, "Nenhum atendimento aguardando registro.")}
        {activeGroup("Próximos atendimentos", upcoming, "Nenhum atendimento futuro agendado.")}
        <div className="rsa-work-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3"><span className="text-sm text-[var(--rsa-muted)]">Consulte os atendimentos anteriores e suas devolutivas.</span><Link href={href({tab:"historico"})} className="inline-flex items-center gap-1 text-sm font-semibold text-[var(--rsa-link)]">Ver histórico <ChevronRight size={16}/></Link></div>
      </div>}
      {tab==="atendimentos" && <div className="flex flex-wrap items-center gap-2 text-sm text-[var(--rsa-muted)]"><Video size={16}/> {room ? "Sala de atendimento configurada." : "Nenhuma sala padrão configurada."} <Link href="/profissional/salas" className="font-semibold text-[var(--rsa-link)] underline">Gerenciar sala</Link></div>}
    </div>
  </main>;
}
