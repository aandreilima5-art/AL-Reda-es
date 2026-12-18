import Link from "next/link";
import {redirect} from "next/navigation";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {respondMentorshipSessionRequest} from "../actions";
import MentorAvailabilityManager from "./availability-manager";

const weekdays=["Domingo","Segunda-feira","Terça-feira","Quarta-feira","Quinta-feira","Sexta-feira","Sábado"];

export default async function MentorAgendaPage(){
 const s=await createSupabaseServerClient();
 const {data:{user}}=await s.auth.getUser();
 if(!user) redirect("/login");
 const [{data:p},{data:mentorAccess}]=await Promise.all([
  s.from("profiles").select("role,full_name").eq("id",user.id).maybeSingle(),
  s.from("mentor_profiles").select("is_enabled").eq("profile_id",user.id).maybeSingle()
 ]);
 const isAdmin=p?.role==="admin";
 if(!isAdmin && p?.role!=="mentor" && mentorAccess?.is_enabled!==true) redirect("/");
 const [{data:availability,error:availabilityError},{data:requests,error:requestsError}]=await Promise.all([
  s.from("mentorship_weekly_availability").select("*").eq("mentor_id",user.id).order("weekday").order("starts_at"),
  s.from("mentorship_session_requests").select("id,requested_at,duration_minutes,student_note,created_at,profiles:student_id(full_name),mentorship_enrollments(id,mentorship_plans(title))").eq("mentor_id",user.id).eq("status","pending").order("requested_at")
 ]);
 return <main className="min-h-screen px-5 py-10"><div className="mx-auto max-w-5xl">
  <Link href="/mentor" className="text-sm">← Painel do mentor</Link>
  <p className="mt-7 text-xs uppercase tracking-widest text-[#a78bfa]">Organização da agenda</p>
  <h1 className="mt-2 text-3xl font-bold">Calendário semanal</h1>
  <p className="mt-2 max-w-3xl text-sm opacity-75">Cadastre faixas recorrentes de disponibilidade. Os alunos vinculados a você poderão solicitar encontros dentro desses horários; a confirmação depende da sua aprovação.</p>
  <MentorAvailabilityManager initial={availability||[]}/>
  <section className="mt-10"><h2 className="text-xl font-semibold">Solicitações pendentes</h2>{requestsError?<p className="mt-3 text-sm text-red-300">{requestsError.message}</p>:!requests?.length?<p className="mt-3 rounded-xl border border-dashed border-white/20 p-6 text-sm opacity-70">Nenhuma solicitação aguardando resposta.</p>:<div className="mt-4 space-y-3">{requests.map((r:any)=><article key={r.id} className="rounded-xl border border-white/10 bg-white/5 p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-semibold">{r.profiles?.full_name||"Aluno"}</h3><p className="mt-1 text-sm opacity-75">{new Date(r.requested_at).toLocaleString("pt-BR",{timeZone:"America/Recife"})} · {r.duration_minutes} min</p><p className="mt-1 text-xs opacity-60">{r.mentorship_enrollments?.mentorship_plans?.title||"Mentoria individual"}</p>{r.student_note?<p className="mt-3 text-sm">{r.student_note}</p>:null}</div><span className="rounded-full bg-amber-400/10 px-3 py-1 text-xs text-amber-200">Aguardando</span></div><form action={respondMentorshipSessionRequest} className="mt-4 flex flex-col gap-3 sm:flex-row"><input type="hidden" name="request_id" value={r.id}/><input name="mentor_note" placeholder="Observação ou orientação (opcional)" className="min-w-0 flex-1 rounded-lg border bg-transparent p-3 text-sm"/><button name="decision" value="approved" className="rounded-lg bg-[#20d6a0] px-4 py-3 text-sm font-bold text-[#06283a]">Confirmar encontro</button><button name="decision" value="rejected" className="rounded-lg border border-red-300/30 px-4 py-3 text-sm text-red-300">Recusar</button></form></article>)}</div>}</section>
 </div></main>;
}
