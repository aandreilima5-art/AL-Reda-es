import Link from "next/link";
import {redirect} from "next/navigation";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {requestMentorshipSession} from "./actions";
import StudentWeeklyStudyCalendar from "./weekly-study-calendar";

function localDateString(date:Date){
 const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Recife",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(date);
 const get=(type:string)=>parts.find(p=>p.type===type)?.value||"";
 return get("year")+"-"+get("month")+"-"+get("day");
}
function buildAvailableSlots(windows:any[],now:Date){
 const output:any[]=[];
 const today=localDateString(now);
 const base=new Date(today+"T12:00:00-03:00");
 for(let offset=0;offset<21;offset++){
  const day=new Date(base);day.setDate(day.getDate()+offset);
  const date=localDateString(day),weekday=day.getDay();
  for(const w of windows.filter(x=>x.weekday===weekday&&x.active)){
   const [sh,sm]=String(w.starts_at).slice(0,5).split(":").map(Number);
   const [eh,em]=String(w.ends_at).slice(0,5).split(":").map(Number);
   const duration=Number(w.slot_minutes),from=sh*60+sm,to=eh*60+em;
   for(let minute=from;minute+duration<=to;minute+=duration){
    const hh=String(Math.floor(minute/60)).padStart(2,"0"),mm=String(minute%60).padStart(2,"0");
    const value=date+"T"+hh+":"+mm+":00-03:00";
    const start=new Date(value);
    if(start>now) output.push({value,label:start.toLocaleString("pt-BR",{timeZone:"America/Recife",weekday:"short",day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"}),duration});
   }
  }
 }
 return output.sort((a,b)=>a.value.localeCompare(b.value));
}

export default async function StudentMentorshipPage(){
 const s=await createSupabaseServerClient();
 const {data:{user}}=await s.auth.getUser();
 if(!user) redirect("/login");
 const {data:p}=await s.from("profiles").select("role,full_name").eq("id",user.id).single();
 if(p?.role!=="student") redirect("/");
 await s.rpc("expire_overdue_mentorship_goals");
 const [{data:rows,error},{data:creditRows, error:creditError}]=await Promise.all([s.from("mentorship_enrollments")
  .select("id,mentor_id,status,starts_at,ends_at,mentorship_plans(title,description,duration_days),mentors:mentor_id(full_name)")
  .eq("student_id",user.id).order("created_at",{ascending:false}),s.from("mentorship_credit_transactions").select("amount_delta,transaction_type,description,created_at").eq("student_id",user.id).order("created_at",{ascending:false})]);
 const active=(rows||[]).find((r:any)=>r.status==="active");
 const mentorshipBalance=(creditRows||[]).reduce((sum:any,row:any)=>sum+Number(row.amount_delta),0);
 let study:any=null,goals:any[]=[],sessions:any[]=[],requests:any[]=[],windows:any[]=[],schedule:any[]=[];
 if(active){
  const [a,b,c,d,e,f]=await Promise.all([
   s.from("mentorship_study_plans").select("*").eq("enrollment_id",active.id).maybeSingle(),
   s.from("mentorship_goals").select("*").eq("enrollment_id",active.id).order("due_date"),
   s.from("mentorship_sessions").select("*").eq("enrollment_id",active.id).order("scheduled_at"),
   s.from("mentorship_session_requests").select("*").eq("enrollment_id",active.id).order("created_at",{ascending:false}),
   active.mentor_id?s.from("mentorship_weekly_availability").select("*").eq("mentor_id",active.mentor_id).eq("active",true).order("weekday").order("starts_at"):Promise.resolve({data:[],error:null}),
   s.from("mentorship_study_schedule_items").select("weekday,starts_at,ends_at,subject,activity,notes").eq("enrollment_id",active.id).order("weekday").order("starts_at")
  ]);
  study=a.data;goals=b.data||[];sessions=c.data||[];requests=d.data||[];windows=e.data||[];schedule=f.data||[];
 }
 const slots=active?.mentor_id?buildAvailableSlots(windows,new Date()):[];
 const requestStatus:any={pending:"Aguardando confirmação",approved:"Confirmada",rejected:"Recusada",cancelled:"Cancelada"};
 return <main className="min-h-screen px-5 py-10"><div className="mx-auto max-w-5xl">
  <Link href="/student" className="text-sm">← Área do aluno</Link>
  <p className="mt-7 text-xs uppercase tracking-widest text-[#20d6a0]">Acompanhamento individual</p>
  <h1 className="mt-2 text-3xl font-bold">Minha mentoria</h1>
  <section className="mt-6 rounded-2xl border border-[#20d6a0]/30 bg-[#20d6a0]/10 p-5"><p className="text-sm opacity-75">Saldo exclusivo de mentoria</p><p className="mt-1 text-3xl font-bold">{mentorshipBalance} créditos</p><p className="mt-1 text-xs opacity-70">Cada sessão confirmada utiliza 1 crédito. Se o mentor cancelar, o crédito retorna automaticamente.</p><Link href="/planos" className="mt-3 inline-flex rounded-lg bg-[#20d6a0] px-4 py-2 text-sm font-bold text-[#06283a]">Comprar créditos de mentoria</Link>{creditError?<p className="mt-2 text-xs text-red-500">Não foi possível carregar o extrato.</p>:null}</section>
  <section className="mt-4 rounded-2xl border p-5"><h2 className="font-semibold">Extrato de créditos de mentoria</h2>{(creditRows||[]).length?(creditRows||[]).map((row:any,index:number)=><div key={index} className="flex flex-wrap justify-between gap-2 border-b py-3 text-sm last:border-0"><div><p>{row.description}</p><p className="text-xs opacity-60">{new Date(row.created_at).toLocaleString("pt-BR",{timeZone:"America/Recife"})}</p></div><strong className={Number(row.amount_delta)>0?"text-emerald-500":"text-red-400"}>{Number(row.amount_delta)>0?"+":""}{row.amount_delta}</strong></div>):<p className="mt-2 text-sm opacity-70">Nenhuma movimentação registrada.</p>}</section>
  {error?<p className="mt-5">Não foi possível carregar sua mentoria: {error.message}</p>:!active?<section className="mt-8 rounded-2xl border p-8"><h2 className="text-xl font-semibold">Você ainda não tem uma mentoria ativa</h2><p className="mt-2">Quando a equipe liberar sua matrícula, seu plano de acompanhamento aparecerá aqui.</p><Link href="/mentoria" className="mt-5 inline-flex rounded-xl bg-[#20d6a0] px-5 py-3 font-bold text-[#06283a]">Conhecer a mentoria</Link></section>:<>
   <section className="mt-8 rounded-2xl border p-6"><p className="text-sm text-[#20d6a0]">PLANO ATIVO</p><h2 className="mt-2 text-2xl font-bold">{(active.mentorship_plans as any)?.title||"Mentoria individual"}</h2><p className="mt-2">{(active.mentorship_plans as any)?.description}</p><p className="mt-4 text-sm">Mentor: {(active.mentors as any)?.full_name||"Em definição"}</p></section>
   <StudentWeeklyStudyCalendar items={schedule}/>
   <section className="mt-6 rounded-2xl border p-6"><h2 className="text-xl font-semibold">Meu plano de estudos</h2>{study?<><h3 className="mt-3 font-semibold">{study.title}</h3><p className="mt-2 whitespace-pre-wrap">{study.objective}</p><p className="mt-3 whitespace-pre-wrap">{study.content}</p></>:<p className="mt-3">Seu mentor ainda está preparando seu plano de estudos.</p>}</section>
   <section className="mt-6 rounded-2xl border p-6"><h2 className="text-xl font-semibold">Metas e tarefas</h2>{goals.length?goals.map(g=><div key={g.id} className="mt-3 rounded-xl border p-4"><p className="font-semibold">{g.title}</p><p className="text-sm">{g.description}</p><p className="mt-1 text-xs">Prazo: {g.due_date||"A definir"} · {g.status==="completed"?"Concluída":g.status==="not_completed"?"Não cumprida":g.status==="in_progress"?"Em andamento":"Pendente"}</p></div>):<p className="mt-3">Nenhuma meta cadastrada ainda.</p>}</section>
   <section className="mt-6 rounded-2xl border p-6"><h2 className="text-xl font-semibold">Solicitar um encontro</h2>{!active.mentor_id?<p className="mt-3 text-sm opacity-70">A administração ainda precisa vincular um mentor à sua matrícula.</p>:!slots.length?<p className="mt-3 text-sm opacity-70">Seu mentor ainda não liberou horários futuros. Volte mais tarde para consultar a agenda.</p>:<><p className="mt-2 text-sm opacity-70">Escolha um horário disponível nas próximas três semanas. A confirmação consome 1 crédito de mentoria; é necessário ter saldo disponível.</p><div className="mt-4 grid gap-3 sm:grid-cols-2">{slots.map((slot:any)=><form key={slot.value} action={requestMentorshipSession} className="rounded-xl border p-4"><input type="hidden" name="enrollment_id" value={active.id}/><input type="hidden" name="requested_at" value={slot.value}/><p className="font-semibold capitalize">{slot.label}</p><p className="mt-1 text-xs opacity-60">{slot.duration} minutos</p><input name="student_note" maxLength={1000} placeholder="Observação (opcional)" className="mt-3 w-full rounded-lg border bg-transparent p-2 text-sm"/><button disabled={mentorshipBalance < 1} className="mt-3 w-full rounded-lg bg-[#20d6a0] px-3 py-2 text-sm font-bold text-[#06283a] disabled:cursor-not-allowed disabled:opacity-40">Solicitar horário</button></form>)}</div>{mentorshipBalance < 1?<p className="mt-3 text-sm text-amber-600">Você precisa comprar créditos de mentoria antes de solicitar um encontro.</p>:null}</>}</section>
   <section className="mt-6 rounded-2xl border p-6"><h2 className="text-xl font-semibold">Minhas solicitações</h2>{requests.length?requests.map((r:any)=><div key={r.id} className="mt-3 rounded-xl border p-4"><p className="font-semibold">{new Date(r.requested_at).toLocaleString("pt-BR",{timeZone:"America/Recife"})}</p><p className="mt-1 text-sm">{r.duration_minutes} minutos · {requestStatus[r.status]||r.status}</p>{r.mentor_note?<p className="mt-2 text-sm opacity-75">Resposta do mentor: {r.mentor_note}</p>:null}</div>):<p className="mt-3 text-sm opacity-70">Você ainda não solicitou encontros.</p>}</section>
   <section className="mt-6 rounded-2xl border p-6"><h2 className="text-xl font-semibold">Encontros confirmados</h2>{sessions.length?sessions.map(x=><div key={x.id} className="mt-3 rounded-xl border p-4"><p className="font-semibold">{new Date(x.scheduled_at).toLocaleString("pt-BR",{timeZone:"America/Recife"})}</p><p className="text-sm">{x.duration_minutes} minutos · {x.status}</p>{x.meeting_url?<a className="text-sm underline" href={x.meeting_url} target="_blank" rel="noreferrer">Acessar encontro</a>:null}</div>):<p className="mt-3">Seus encontros aparecerão aqui.</p>}</section>
  </>}
 </div></main>;
}
