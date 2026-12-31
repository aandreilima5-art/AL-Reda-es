import { getRequestRoleProfile } from "@/lib/workspace-context";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, ChevronDown, ChevronLeft, ChevronRight, Clock3, FilePenLine, GraduationCap, Headphones, MessageCircleQuestion, Search, Users, Wallet, CalendarDays, ClipboardCheck, ArrowUpRight } from "lucide-react";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";
import CreditForm from "./credit-form";
import { WALLETS, creditsHref, uuidPattern, type Transaction, type WalletSummary } from "./wallets";

type Student = { id: string; full_name: string | null; created_at: string };
type Database = Awaited<ReturnType<typeof createSupabaseServerClient>>;
type LedgerRow = Omit<Transaction, "wallet">;
type WalletDefinition = (typeof WALLETS)[number];
const PAGE_SIZE = 20;
const HISTORY_SIZE = 150;
const panel = "rounded-xl border border-[var(--rsa-line)] bg-[var(--rsa-surface)]";
const secondary = "rounded-lg border border-[var(--rsa-line)] px-3 py-2 text-sm font-medium hover:bg-[var(--rsa-accent-soft)]";
const icons = {
  essay: FilePenLine, monitoring: Headphones, mentorship: GraduationCap, privateLesson: Users,
  individual: CalendarDays, interactive: MessageCircleQuestion, accompaniment: ClipboardCheck, monitoringLimit: CalendarDays,
};
const transactionLabels: Record<string, string> = {
  purchase: "Compra", debit: "Consumo", adjustment: "Ajuste manual", refund: "Estorno",
  expiration: "Expiração", booking: "Agendamento", grant: "Concessão", credit: "Crédito",
  consumption: "Consumo", correction: "Correção", release: "Liberação",
};

function parsePage(value: string | undefined) {
  const number = Number(value || "1");
  return Number.isSafeInteger(number) && number > 0 ? Math.min(number, 100000) : 1;
}

function initials(name: string | null) {
  return (name || "Aluno").trim().split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0].toUpperCase()).join("") || "A";
}

function sorted(rows: Transaction[]) {
  return rows.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || b.id.localeCompare(a.id));
}

async function readWallet(db: Database, definition: WalletDefinition, studentId: string) {
  // Fetch all rows for this student's balance, in stable chunks below the API's row limit.
  const chunkSize = 250;
  let balance = 0;
  let bookings = 0;
  const recent: Transaction[] = [];
  for (let offset = 0; ; offset += chunkSize) {
    const { data, error } = await db.from(definition.table)
      .select("id,student_id,transaction_type,amount_delta,description,created_at")
      .eq("student_id", studentId)
      .order("created_at", { ascending: false }).order("id", { ascending: false })
      .range(offset, offset + chunkSize - 1);
    if (error) return { summary: { key: definition.key, balance: null, bookings: 0 }, recent: [] as Transaction[] };
    const rows = (data || []) as LedgerRow[];
    for (const row of rows) {
      balance += Number(row.amount_delta);
      if (definition.key === "monitoringLimit" && row.transaction_type === "booking") bookings -= Number(row.amount_delta);
      if (recent.length < HISTORY_SIZE) recent.push({ ...row, wallet: definition.key });
    }
    if (rows.length < chunkSize) break;
  }
  return { summary: { key: definition.key, balance, bookings }, recent };
}

async function readRecentWallet(db: Database, definition: WalletDefinition) {
  const { data, error } = await db.from(definition.table)
    .select("id,student_id,transaction_type,amount_delta,description,created_at")
    .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(HISTORY_SIZE);
  return { error: Boolean(error), rows: ((data || []) as LedgerRow[]).map(row => ({ ...row, wallet: definition.key })) };
}

function History({ rows, names, failed = false }: { rows: Transaction[]; names?: Map<string, string>; failed?: boolean }) {
  return (
    <div className={panel + " overflow-hidden"}>
      {failed && <div role="alert" className="border-b border-red-500/30 bg-red-500/10 p-4 text-sm">Algumas carteiras não puderam ser consultadas. O extrato abaixo pode estar incompleto.</div>}
      {rows.length === 0 ? <div className="p-6 text-sm text-[var(--rsa-muted)]">{failed ? "Não foi possível consultar as movimentações." : "Nenhuma movimentação registrada."}</div> :
        <div className="divide-y divide-[var(--rsa-line)]">
          {rows.map(item => {
            const wallet = WALLETS.find(w => w.key === item.wallet)!;
            const Icon = icons[wallet.key];
            const positive = Number(item.amount_delta) > 0;
            return <div key={item.wallet + ":" + item.id} className="flex items-start gap-3 px-4 py-3.5 sm:px-5">
              <div className="mt-0.5 shrink-0 rounded-lg bg-[var(--rsa-accent-soft)] p-2 text-[var(--rsa-text)]"><Icon size={17} aria-hidden="true"/></div>
              <div className="min-w-0 flex-1">
                {names && <Link href={creditsHref({ student: item.student_id })} prefetch={false} className="block break-words text-sm font-semibold hover:underline">{names.get(item.student_id) || "Aluno"} <ArrowUpRight className="inline" size={12}/></Link>}
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium">{wallet.label}<span className="rounded-full bg-[var(--rsa-accent-soft)] px-2 py-0.5 text-[11px] font-medium">{transactionLabels[item.transaction_type] || item.transaction_type}</span></div>
                <div className="mt-1 break-words text-xs text-[var(--rsa-muted)]">{item.description || "Movimentação de créditos"}</div>
                <div className="mt-1 text-xs text-[var(--rsa-muted)]">{new Date(item.created_at).toLocaleString("pt-BR", { timeZone: "America/Recife", dateStyle: "short", timeStyle: "short" })}</div>
              </div>
              <span className={`shrink-0 rounded-lg border px-2.5 py-1 text-sm font-bold tabular-nums ${positive ? "border-emerald-500/40 bg-emerald-500/10" : "border-rose-500/40 bg-rose-500/10"}`}>{positive ? "+" : ""}{item.amount_delta}</span>
            </div>;
          })}
        </div>}
    </div>
  );
}

function WalletDetails({ student, summaries, rows }: { student: Student; summaries: WalletSummary[]; rows: Transaction[] }) {
  const limit = summaries.find(item => item.key === "monitoringLimit");
  const failed = summaries.some(item => item.balance === null);
  return <div id={"credit-details-" + student.id} className="space-y-5 border-t border-[var(--rsa-line)] bg-[var(--rsa-bg)] p-3 sm:p-5">
    {failed && <div role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm">Alguns saldos não puderam ser carregados. Carteiras indisponíveis não serão exibidas como saldo zero.</div>}
    <div>
      <h3 className="mb-3 text-sm font-semibold">Carteiras disponíveis</h3>
      <div className="grid gap-2 grid-cols-2 lg:grid-cols-3">
        {WALLETS.filter(item => item.key !== "monitoringLimit").map(wallet => {
          const balance = summaries.find(item => item.key === wallet.key)?.balance;
          const Icon = icons[wallet.key];
          return <div key={wallet.key} className={panel + " min-w-0 p-3 sm:p-4"}>
            <div className="flex items-start gap-2"><Icon size={17} className="mt-0.5 shrink-0 text-[var(--rsa-muted)]" aria-hidden="true"/><span className="text-xs leading-5 font-medium text-[var(--rsa-muted)]">{wallet.label}</span></div>
            <div className="mt-2 text-2xl font-semibold tabular-nums">{balance == null ? "—" : balance}</div>
            {balance == null ? <div className="text-xs text-[var(--rsa-muted)]">Indisponível</div> : wallet.key === "monitoring" ? <div className="text-xs text-[var(--rsa-muted)]">Ajustável no formulário abaixo</div> : null}
          </div>;
        })}
      </div>
      <div className={panel + " mt-3 p-3 sm:p-4"}>
        <div className="flex items-center gap-2 text-sm font-semibold"><CalendarDays size={16} aria-hidden="true"/> Limite de agendamentos de monitoria</div>
        <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
          <div><span className="text-[var(--rsa-muted)]">Limite máximo</span><div className="mt-1 text-lg font-semibold tabular-nums">{limit?.balance == null ? "—" : limit.balance + limit.bookings}</div></div>
          <div><span className="text-[var(--rsa-muted)]">Agendadas*</span><div className="mt-1 text-lg font-semibold tabular-nums">{limit?.balance == null ? "—" : limit.bookings}</div></div>
          <div><span className="text-[var(--rsa-muted)]">Restantes</span><div className="mt-1 text-lg font-semibold tabular-nums">{limit?.balance == null ? "—" : limit.balance}</div></div>
        </div>
        <div className="mt-2 text-xs text-[var(--rsa-muted)]">*Total histórico de agendamentos registrados. O limite e o saldo da carteira são independentes.</div>
      </div>
    </div>
    <CreditForm key={student.id} studentId={student.id} summaries={summaries}/>
    <details className={panel + " group overflow-hidden"}>
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-4 font-semibold [&::-webkit-details-marker]:hidden"><span className="flex items-center gap-2"><Clock3 size={17} aria-hidden="true"/> Extrato do aluno <span className="text-xs font-normal text-[var(--rsa-muted)]">({rows.length} recentes)</span></span><ChevronDown size={17} className="transition-transform group-open:rotate-180" aria-hidden="true"/></summary>
      <div className="border-t border-[var(--rsa-line)]"><History rows={rows} failed={failed}/></div>
    </details>
  </div>;
}

export default async function AdminCreditsPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string; student?: string; view?: string; wallet?: string }> }) {
  const db = await createSupabaseServerClient();
  const user=await getRequestUser();
  if (!user) redirect("/login");
  const me=await getRequestRoleProfile(user.id);
  if (me?.role !== "admin") redirect("/");

  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 120) : "";
  const page = parsePage(params.page);
  const isHistory = params.view === "history";
  const studentId = typeof params.student === "string" && uuidPattern.test(params.student) ? params.student : undefined;
  const chosenWallet = WALLETS.find(wallet => wallet.key === params.wallet);

  let content;
  if (isHistory) {
    const sources = await Promise.all((chosenWallet ? [chosenWallet] : WALLETS).map(wallet => readRecentWallet(db, wallet)));
    const rows = sorted(sources.flatMap(source => source.rows)).slice(0, HISTORY_SIZE);
    const ids = [...new Set(rows.map(row => row.student_id))];
    const { data: people, error: nameError } = ids.length ? await db.from("profiles").select("id,full_name").in("id", ids) : { data: [], error: null };
    const names = new Map<string, string>((people || []).map(person => [person.id, person.full_name || "Aluno sem nome"]));
    content = <section className="mt-5 space-y-4">
      <div className="flex flex-wrap gap-2">
        {[{ key: "", label: "Todas" }, ...WALLETS].map(wallet => <Link key={wallet.key} href={creditsHref({ view: "history", wallet: wallet.key })} aria-current={(chosenWallet?.key || "") === wallet.key ? "page" : undefined} prefetch={false} className={(chosenWallet?.key || "") === wallet.key ? "rounded-lg bg-[#174638] px-3 py-2 text-xs font-semibold text-white" : "rounded-lg border border-[var(--rsa-line)] px-3 py-2 text-xs hover:bg-[var(--rsa-accent-soft)]"}>{wallet.label}</Link>)}
      </div>
      <div className="text-sm text-[var(--rsa-muted)]">Até {HISTORY_SIZE} movimentações mais recentes{chosenWallet ? " desta carteira" : " de todas as carteiras"}.</div>
      <History rows={rows} names={names} failed={Boolean(nameError) || sources.some(source => source.error)}/>
    </section>;
  } else {
    let listQuery = db.from("profiles").select("id,full_name,created_at", { count: "exact" }).eq("role", "student");
    if (q) listQuery = uuidPattern.test(q) ? listQuery.eq("id", q) : listQuery.ilike("full_name", "%" + q.replace(/[%_\\]/g, char => "\\" + char) + "%");
    const start = (page - 1) * PAGE_SIZE;
    const [{ data: people, error: listError, count }, selectedResult] = await Promise.all([
      listQuery.order("full_name", { ascending: true, nullsFirst: false }).order("id").range(start, start + PAGE_SIZE - 1),
      studentId ? db.from("profiles").select("id,full_name,created_at").eq("role", "student").eq("id", studentId).maybeSingle() : Promise.resolve({ data: null, error: null }),
    ]);
    const students = (people || []) as Student[];
    const selected = selectedResult.data as Student | null;
    const results = selected ? await Promise.all(WALLETS.map(wallet => readWallet(db, wallet, selected.id))) : [];
    const summaries = results.map(result => result.summary);
    const recent = sorted(results.flatMap(result => result.recent)).slice(0, HISTORY_SIZE);
    const pages = Math.max(1, Math.ceil((count || 0) / PAGE_SIZE));
    const outsidePage = !!selected && !students.some(student => student.id === selected.id);
    function renderStudent(student: Student) {
      const open = student.id === selected?.id;
      return <div key={student.id} className={panel + (open ? " ring-1 ring-[var(--rsa-accent)]" : "") + " overflow-hidden"}>
        <Link href={creditsHref({ q, page, student: open ? undefined : student.id })} scroll={false} prefetch={false} aria-expanded={open} aria-controls={open ? "credit-details-" + student.id : undefined} className={"flex min-w-0 items-center gap-3 px-3 py-3 sm:px-5 sm:py-3.5 transition-colors hover:bg-[var(--rsa-accent-soft)]" + (open ? " bg-[var(--rsa-accent-soft)]" : "")}>
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[var(--rsa-accent-soft)] text-xs font-semibold">{initials(student.full_name)}</span>
          <span className="min-w-0 flex-1"><span className="block break-words text-sm font-semibold">{student.full_name || "Aluno sem nome"}</span><span title={student.id} className="block text-xs text-[var(--rsa-muted)]">ID: {student.id.slice(0, 8)}</span></span>
          <span className="hidden text-xs text-[var(--rsa-muted)] sm:block">{open ? "Recolher" : "Ver créditos"}</span><ChevronDown size={18} className={"shrink-0 transition-transform" + (open ? " rotate-180" : "")} aria-hidden="true"/>
        </Link>
        {open && <WalletDetails student={student} summaries={summaries} rows={recent}/>}
      </div>;
    }
    content = <section className="mt-5 space-y-4">
      <form action="/admin/creditos" method="get" className={panel + " flex flex-wrap items-center gap-3 p-3 sm:p-4"}>
        <label className="flex min-w-0 flex-1 items-center gap-2"><Search size={19} className="shrink-0 text-[var(--rsa-muted)]" aria-hidden="true"/><input key={q} name="q" aria-label="Buscar aluno por nome ou ID completo" maxLength={120} defaultValue={q} placeholder="Buscar aluno pelo nome ou ID" className="min-w-0 flex-1 rounded-lg border border-[var(--rsa-line)] px-3 py-2.5 text-sm"/></label>
        <button className="rounded-lg bg-[#174638] px-4 py-2.5 text-sm font-semibold text-white">Buscar</button>
        {q && <Link href="/admin/creditos" className={secondary}>Limpar</Link>}
      </form>
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Alunos {count !== null && <span className="ml-1 text-sm font-normal text-[var(--rsa-muted)]">· {count}</span>}</h2><span className="text-xs text-[var(--rsa-muted)]">Clique no aluno para abrir ou recolher</span></div>
      {selectedResult.error && <div role="alert" className="rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-sm">Não foi possível localizar o aluno selecionado.</div>}
      {studentId && !selected && !selectedResult.error && <div className={panel + " p-4 text-sm"}>Aluno não encontrado ou não está ativo.</div>}
      {outsidePage && selected && <div className="space-y-2"><div className="text-xs font-semibold text-[var(--rsa-muted)]">Aluno selecionado</div>{renderStudent(selected)}</div>}
      {listError ? <div role="alert" className={panel + " p-5 text-sm"}>Não foi possível carregar a lista de alunos. Tente novamente.</div> : students.length ? <div className="space-y-2.5">{students.map(renderStudent)}</div> : <div className={panel + " p-6 text-center text-sm text-[var(--rsa-muted)]"}>{q ? "Nenhum aluno encontrado para esta busca." : "Nenhum aluno nesta página."}</div>}
      {!listError && (pages > 1 || page > 1) && <div className="flex flex-wrap items-center justify-between gap-3">
        {page > 1 ? <Link href={creditsHref({ q, page: Math.min(page - 1, pages) })} className={secondary + " inline-flex items-center gap-1"}><ChevronLeft size={16}/>Anterior</Link> : <span/>}
        <span className="text-xs text-[var(--rsa-muted)]">Página {page} de {pages}</span>
        {page < pages ? <Link href={creditsHref({ q, page: page + 1 })} className={secondary + " inline-flex items-center gap-1"}>Próxima<ChevronRight size={16}/></Link> : <span/>}
      </div>}
    </section>;
  }

  return <main className="min-h-screen text-[var(--rsa-text)]">
    <div className="mx-auto max-w-6xl px-4 py-7 sm:px-7 sm:py-10">
      <Link href="/admin" className="inline-flex items-center gap-2 text-sm text-[var(--rsa-muted)] hover:underline"><ArrowLeft size={16}/>Painel administrativo</Link>
      <div data-rsa-page-title="group" className="mt-5 flex items-center gap-3"><div className="rounded-xl bg-[var(--rsa-accent-soft)] p-3"><Wallet size={25} aria-hidden="true"/></div><div><h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Créditos</h1><div className="mt-1 text-sm text-[var(--rsa-muted)]">Saldos, ajustes e movimentações em um só lugar.</div></div></div>
      <nav aria-label="Gestão de créditos" className="mt-7 flex flex-wrap gap-2 border-b border-[var(--rsa-line)] pb-3">
        <Link href="/admin/creditos" prefetch={false} aria-current={!isHistory ? "page" : undefined} className={!isHistory ? "inline-flex items-center gap-2 rounded-lg bg-[#174638] px-4 py-2.5 text-sm font-semibold text-white" : secondary + " inline-flex items-center gap-2"}><Users size={17}/>Créditos por aluno</Link>
        <Link href={creditsHref({ view: "history" })} prefetch={false} aria-current={isHistory ? "page" : undefined} className={isHistory ? "inline-flex items-center gap-2 rounded-lg bg-[#174638] px-4 py-2.5 text-sm font-semibold text-white" : secondary + " inline-flex items-center gap-2"}><Clock3 size={17}/>Extrato geral</Link>
      </nav>
      {content}
    </div>
  </main>;
}
