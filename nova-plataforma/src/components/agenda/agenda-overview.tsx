import Link from "next/link";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import UnifiedCalendar,{type AgendaEvent} from "./unified-calendar";
export async function loadAgenda(){
 const s=await createSupabaseServerClient(),today=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Recife",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
 const from=new Date(today+"T00:00:00-03:00"),to=new Date(from);to.setUTCDate(to.getUTCDate()+21);
 const {data,error}=await s.rpc("my_unified_agenda",{p_from:from.toISOString(),p_to:to.toISOString()});
 return {events:(Array.isArray(data)?data:[]) as AgendaEvent[],from:today,error:!!error};
}
export default async function AgendaOverview(){
 const {events,from,error}=await loadAgenda();
 return <div className="my-4 space-y-2"><Link href="/profissional/agenda" className="inline-flex rounded-xl border border-[var(--rsa-line)] bg-[var(--rsa-surface)] px-4 py-2 text-sm font-semibold text-[var(--rsa-link)]">Abrir agenda unificada →</Link>{error?<p role="alert" className="text-xs text-[var(--rsa-muted)]">Não foi possível consultar todos os serviços. Atualize antes de liberar horários.</p>:<UnifiedCalendar events={events} from={from} compact/>}</div>;
}
