import Link from "next/link";
import {redirect} from "next/navigation";
import {getRequestUser} from "@/lib/supabase/server";
import {getWorkspaceContext} from "@/lib/workspace-context";
import UnifiedCalendar from "@/components/agenda/unified-calendar";
import {loadAgenda} from "@/components/agenda/agenda-overview";
import {saveAgendaTime,removeAgendaBlock} from "./actions";

const field="mt-1 w-full rounded-xl border border-[var(--rsa-line)] bg-[var(--rsa-surface)] px-3 py-2.5 text-sm";
export default async function ProfessionalAgenda({searchParams}:{searchParams:Promise<{ok?:string;erro?:string}>}){
 const user=await getRequestUser();if(!user)redirect("/login");const access=await getWorkspaceContext(user.id);
 if(!access.hasProfile||!(access.corrector||access.mentor||access.monitor||access.interactive||access.teacher||access.role==="mentor"||access.role==="admin"))redirect("/");
 const {events,from,error}=await loadAgenda(),params=await searchParams;
 const services=[
  ...(access.corrector?[{label:"Monitoria de redação",href:"/corrector/monitoria"}]:[]),
  ...(access.mentor||access.role==="mentor"||access.role==="admin"?[{label:"Mentoria · horários recorrentes",href:"/mentor/agenda"}]:[]),
  ...(access.monitor?[{label:"Monitoria de simulados",href:"/acompanhamento-monitor?tab=agenda"}]:[]),
  ...(access.interactive?[{label:"Monitoria individual",href:"/monitoria-interativa/individual"},{label:"Monitoria interativa",href:"/monitoria-interativa"}]:[]),
  ...(access.teacher?[{label:"Aulas particulares",href:"/professor"}]:[])
 ];
 return <main className="mx-auto max-w-7xl space-y-5 px-4 py-7 sm:px-7">
  <header data-rsa-page-title="group"><h1 className="text-3xl font-bold">Minha agenda profissional</h1><p className="mt-1 text-sm text-[var(--rsa-muted)]">Todos os seus compromissos, disponibilidades e bloqueios em um só lugar.</p></header>
  {params.ok&&<p role="status" className="rounded-xl border p-3 text-sm text-[var(--rsa-success)]">{params.ok}</p>}{params.erro&&<p role="alert" className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-800">{params.erro}</p>}
  {error?<p role="alert" className="rounded-xl border p-4 text-sm">Não foi possível carregar a agenda. Atualize a página antes de publicar novos horários.</p>:<><UnifiedCalendar events={events} from={from}/>
  <div className="grid gap-4 lg:grid-cols-2">
   {(access.corrector||access.monitor)&&<section className="rounded-2xl border border-[var(--rsa-line)] bg-[var(--rsa-surface)] p-4"><h2 className="font-bold">Liberar um horário</h2><p className="mt-1 text-xs text-[var(--rsa-muted)]">Bloco avulso de 30 min. Só aparece para o aluno na modalidade escolhida.</p><form action={saveAgendaTime} className="mt-3 space-y-3"><label className="block text-sm font-semibold">Modalidade<select name="service" className={field} required>{access.corrector&&<option value="redacao">Monitoria de redação</option>}{access.monitor&&<option value="simulado">Monitoria de simulados</option>}</select></label><label className="block text-sm font-semibold">Data e início<input type="datetime-local" name="start" step={1800} required className={field}/></label><button className="rsa-action rounded-xl px-4 py-2 text-sm font-semibold">Liberar horário</button></form></section>}
   <section className="rounded-2xl border border-[var(--rsa-line)] bg-[var(--rsa-surface)] p-4"><h2 className="font-bold">Bloquear horário pessoal</h2><p className="mt-1 text-xs text-[var(--rsa-muted)]">Oculta horários disponíveis de todos os serviços. Não cancela reservas existentes.</p><form action={saveAgendaTime} className="mt-3 space-y-3"><input name="service" type="hidden" value="bloqueio"/><div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm font-semibold">Início<input type="datetime-local" name="start" required className={field}/></label><label className="block text-sm font-semibold">Fim<input type="datetime-local" name="end" required className={field}/></label></div><label className="block text-sm font-semibold">Identificação privada (opcional)<input name="label" maxLength={100} placeholder="Compromisso pessoal" className={field}/></label><button className="rsa-action rounded-xl px-4 py-2 text-sm font-semibold">Bloquear horário</button></form>
   {events.filter(e=>e.service==="bloqueio"&&Date.parse(e.ends_at)>Date.now()).map(e=><form action={removeAgendaBlock} key={e.event_id} className="mt-3 flex items-center justify-between gap-2 border-t pt-3 text-xs"><input type="hidden" name="id" value={e.event_id}/><span>{e.label} · {new Date(e.starts_at).toLocaleString("pt-BR",{timeZone:"America/Recife"})}</span><button className="rounded-lg border px-2 py-1">Desbloquear</button></form>)}</section>
  </div></>}
  <section className="rounded-2xl border border-[var(--rsa-line)] bg-[var(--rsa-surface)] p-4"><h2 className="font-bold">Editar disponibilidades e atendimentos</h2><p className="mt-1 text-xs text-[var(--rsa-muted)]">As configurações específicas de cada serviço continuam funcionando e aparecem na agenda acima.</p><div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{services.map(s=><Link href={s.href} key={s.href} className="rounded-xl border border-[var(--rsa-line)] px-3 py-3 text-sm font-semibold text-[var(--rsa-link)]">{s.label} →</Link>)}</div></section>
 </main>;
}
