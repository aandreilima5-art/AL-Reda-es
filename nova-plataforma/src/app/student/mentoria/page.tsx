import { getRequestRoleProfile } from "@/lib/workspace-context";
import Link from "next/link";
import MeetingButton from "@/components/pedagogy/meeting-button";
import BookingControls from "@/components/pedagogy/booking-controls";
import {redirect} from "next/navigation";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";
import StudentWeeklyStudyCalendar from "./weekly-study-calendar";
import {requestMentorshipSession,selectMentorshipMentor} from "./actions";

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
 const user=await getRequestUser();
 if(!user) redirect("/login");
 const p=await getRequestRoleProfile(user.id);
 if(p?.role!=="student") redirect("/");
 const expiry=Promise.resolve(s.rpc("expire_overdue_mentorship_goals"));
 const [{data:rows,error},{data:balanceRows,error:creditError}]=await Promise.all([s.from("mentorship_enrollments")
  .select("id,mentor_id,status,starts_at,ends_at,billing_payment_id,billing_product_id,mentors:mentor_id(full_name)")
  .eq("student_id",user.id).order("created_at",{ascending:false}),s.rpc("student_credit_balances")]);
 const active=(rows||[]).find((r:any)=>r.status==="active");
 const pendingEnrollment=(rows||[]).find((r:any)=>r.status==="pending"&&(r.billing_payment_id||r.billing_product_id));
 const {data:availableMentors}=pendingEnrollment?await s.from("mentor_public_profiles").select("mentor_id,display_name,photo_url,headline,age,education,trajectory,subjects,teaching_style,interests,favorite_music,hobbies").order("display_name"):{data:[] as any[]};
 const mentorshipBalance=Number((balanceRows||[]).find((x:any)=>x.kind==="mentorship")?.balance||0);
 // First access requires a mentorship purchase/credit. Once an enrollment exists, access remains even at zero balance.
 if(!error && !creditError && (rows||[]).length===0 && mentorshipBalance<=0) redirect("/student");
 let study:any=null,goals:any[]=[],sessions:any[]=[],requests:any[]=[],windows:any[]=[],schedule:any[]=[],dailyTasks:any[]=[],checklistError=false;
 if(active){
  const rolloverPromise=Promise.resolve(s.rpc("rollover_mentorship_commitments",{target_enrollment_id:active.id}));
  const [a,b,c,d,e,f,g,rollover]=await Promise.all([
   s.from("mentorship_study_plans").select("*").eq("enrollment_id",active.id).maybeSingle(),
   expiry.then(()=>s.from("mentorship_goals").select("*").eq("enrollment_id",active.id).order("due_date")),
   s.from("mentorship_sessions").select("*").eq("enrollment_id",active.id).order("scheduled_at"),
   s.from("mentorship_session_requests").select("*").eq("enrollment_id",active.id).order("created_at",{ascending:false}),
   active.mentor_id?s.from("mentorship_weekly_availability").select("*").eq("mentor_id",active.mentor_id).eq("active",true).order("weekday").order("starts_at"):Promise.resolve({data:[],error:null}),
   s.from("mentorship_study_schedule_items").select("weekday,starts_at,ends_at,subject,activity,notes").eq("enrollment_id",active.id).order("weekday").order("starts_at"),
   rolloverPromise.then(()=>s.from("mentorship_daily_tasks").select("id,weekday,title,details,status,time_period").eq("enrollment_id",active.id).order("weekday").order("created_at")),rolloverPromise
  ]);
  study=a.data;goals=b.data||[];sessions=c.data||[];requests=d.data||[];windows=e.data||[];schedule=f.data||[];checklistError=!!(rollover.error||g.error);dailyTasks=checklistError?[]:g.data||[];
 }
 await expiry;
 const slots=active?.mentor_id?buildAvailableSlots(windows,new Date()):[];
 const requestStatus:any={pending:"Aguardando confirmação",approved:"Confirmada",rejected:"Recusada",cancelled:"Cancelada"};
 return <main className="min-h-screen px-5 py-10"><div className="mx-auto max-w-5xl">
  <Link href="/student" className="text-sm">← Área do aluno</Link>
  <div data-rsa-page-title="cluster"><p className="mt-7 text-xs uppercase tracking-widest text-[#20d6a0]">Acompanhamento individual</p>
  <h1 className="mt-2 text-3xl font-bold tracking-tight">Minha mentoria</h1>
  <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">Seu espaço de acompanhamento: consulte sua rotina, acompanhe suas metas e organize os próximos encontros com seu mentor.</p></div>
  <section className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
   <div className="rounded-2xl border border-slate-200 bg-gradient-to-br from-[#edf2ff] to-white p-4"><p className="text-xs font-semibold uppercase tracking-wide text-[#5369a5]">Metas concluídas</p><p className="mt-2 text-3xl font-bold text-slate-900">{goals.filter(g=>g.status==="completed").length}<span className="ml-1 text-sm font-medium text-slate-400">/ {goals.length}</span></p><p className="mt-1 text-xs text-slate-500">Objetivos alcançados</p></div>
   <div className="rounded-2xl border border-slate-200 bg-gradient-to-br from-[#f3edff] to-white p-4"><p className="text-xs font-semibold uppercase tracking-wide text-[#8068b4]">Em andamento</p><p className="mt-2 text-3xl font-bold text-slate-900">{goals.filter(g=>g.status==="in_progress"||g.status==="pending").length}</p><p className="mt-1 text-xs text-slate-500">Metas para trabalhar</p></div>
   <div className="rounded-2xl border border-slate-200 bg-gradient-to-br from-[#eaf7f6] to-white p-4"><p className="text-xs font-semibold uppercase tracking-wide text-[#397d83]">Rotina semanal</p><p className="mt-2 text-3xl font-bold text-slate-900">{new Set(schedule.map((x:any)=>x.weekday)).size}/7</p><p className="mt-1 text-xs text-slate-500">Dias com horários publicados</p></div>
   <div className="rounded-2xl border border-slate-200 bg-gradient-to-br from-[#fff4e9] to-white p-4"><p className="text-xs font-semibold uppercase tracking-wide text-[#a66c37]">Próximos encontros</p><p className="mt-2 text-3xl font-bold text-slate-900">{sessions.filter(x=>x.status==="scheduled"&&new Date(x.scheduled_at)>new Date()).length}</p><p className="mt-1 text-xs text-slate-500">Sessões agendadas</p></div>
  </section>
  <nav className="mt-4 flex flex-wrap gap-2 text-sm"><a href="#calendario" className="rounded-full border border-[#d9dff0] bg-white px-4 py-2 font-medium text-[#5369a5]">Meu calendário ↓</a><a href="#metas" className="rounded-full border border-[#d9dff0] bg-white px-4 py-2 font-medium text-[#8068b4]">Metas e tarefas ↓</a><a href="#encontros" className="rounded-full border border-[#d9dff0] bg-white px-4 py-2 font-medium text-[#397d83]">Encontros ↓</a><Link href="/student/questoes?tab=listas" className="rounded-full border border-[var(--rsa-line)] px-4 py-2 font-medium">Listas de questões</Link></nav>
  {error?<p className="mt-5">Não foi possível carregar sua mentoria: {error.message}</p>:!active&&pendingEnrollment?<section className="mt-8 rounded-3xl border border-[#dcd5f0] bg-gradient-to-br from-[#f8f5ff] to-white p-6 shadow-sm sm:p-8"><p className="text-xs font-bold uppercase tracking-wider text-[#8068b4]">Próxima etapa da sua mentoria</p><h2 className="mt-2 text-2xl font-bold text-[#30264b]">Escolha seu mentor</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-[#6e6680]">Seu pagamento foi confirmado e sua mentoria está liberada. Conheça os mentores disponíveis e escolha quem acompanhará sua preparação.</p>{(availableMentors||[]).length?<div className="mt-6 grid gap-4 md:grid-cols-2">{(availableMentors||[]).map((mentor:any)=><article key={mentor.mentor_id} className="overflow-hidden rounded-2xl border border-[#e7e1f2] bg-white"><div className="flex gap-4 p-5">{mentor.photo_url?<img src={mentor.photo_url} alt={mentor.display_name} className="h-20 w-20 rounded-2xl object-cover"/>:<div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-[#eee9fb] text-2xl font-bold text-[#8068b4]">{mentor.display_name?.slice(0,1)||"M"}</div>}<div className="min-w-0"><h3 className="text-lg font-bold text-[#30264b]">{mentor.display_name}</h3>{mentor.headline?<p className="mt-1 text-sm text-[#8068b4]">{mentor.headline}</p>:null}{mentor.age?<p className="mt-1 text-xs text-[#81798e]">{mentor.age} anos</p>:null}</div></div><div className="space-y-2 px-5 pb-4 text-sm text-[#625b70]">{mentor.education?<p><strong>Formação:</strong> {mentor.education}</p>:null}{mentor.trajectory?<p><strong>Trajetória:</strong> {mentor.trajectory}</p>:null}{mentor.subjects?<p><strong>Áreas:</strong> {mentor.subjects}</p>:null}{mentor.teaching_style?<p><strong>Estilo de acompanhamento:</strong> {mentor.teaching_style}</p>:null}{mentor.interests?<p><strong>Interesses:</strong> {mentor.interests}</p>:null}{mentor.favorite_music?<p><strong>Músicas:</strong> {mentor.favorite_music}</p>:null}{mentor.hobbies?<p><strong>Hobbies:</strong> {mentor.hobbies}</p>:null}</div><form action={selectMentorshipMentor} className="border-t border-[#eeeaf5] p-5"><input type="hidden" name="enrollment_id" value={pendingEnrollment.id}/><input type="hidden" name="mentor_id" value={mentor.mentor_id}/><button className="w-full rounded-xl bg-[#8068b4] px-4 py-3 text-sm font-bold text-white hover:bg-[#7056a5]">Escolher {mentor.display_name}</button></form></article>)}</div>:<p className="mt-5 rounded-xl bg-white p-4 text-sm text-[#786f88]">Ainda não há mentores com perfil publicado. Volte em breve ou entre em contato com a equipe.</p>}</section>:!active?<section className="mt-8 rounded-2xl border p-8"><h2 className="text-xl font-semibold">Você ainda não tem uma mentoria ativa</h2><p className="mt-2">Quando a equipe liberar sua matrícula, seu plano de acompanhamento aparecerá aqui.</p><Link href="/mentoria" className="mt-5 inline-flex rounded-xl bg-[#20d6a0] px-5 py-3 font-bold text-[#06283a]">Conhecer a mentoria</Link></section>:<>
   <div className="mt-6 rounded-xl border border-[var(--rsa-line)] p-4"><span className="text-sm text-[var(--rsa-muted)]">Seu mentor</span><h2 className="mt-1 font-semibold">{(active.mentors as any)?.full_name||"Em definição"}</h2></div>
   <div id="calendario">{checklistError&&<p role="alert" className="mt-4 text-sm">Não foi possível atualizar o checklist. Recarregue a página.</p>}<StudentWeeklyStudyCalendar items={schedule} tasks={dailyTasks}/></div>
   <section className="mt-6 rounded-2xl border p-6"><h2 className="text-xl font-semibold">Meu plano de estudos</h2>{study?<><h3 className="mt-3 font-semibold">{study.title}</h3><p className="mt-2 whitespace-pre-wrap">{study.objective}</p><p className="mt-3 whitespace-pre-wrap">{study.content}</p></>:<p className="mt-3">Seu mentor ainda está preparando seu plano de estudos.</p>}</section>
   <section id="metas" className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"><div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-xs font-bold uppercase tracking-wider text-[#8068b4]">Evolução pessoal</p><h2 className="mt-1 text-xl font-semibold">Metas e tarefas</h2></div><span className="rounded-full bg-[#f2edff] px-3 py-1 text-xs font-semibold text-[#7058a8]">{goals.filter(g=>g.status==="completed").length} de {goals.length} concluídas</span></div>{goals.length?goals.map(g=><div key={g.id} className="mt-3 rounded-xl border p-4"><p className="font-semibold">{g.title}</p><p className="text-sm">{g.description}</p><p className="mt-1 text-xs">Prazo: {g.due_date||"A definir"} · {g.status==="completed"?"Concluída":g.status==="not_completed"?"Não cumprida":g.status==="in_progress"?"Em andamento":"Pendente"}</p></div>):<p className="mt-3">Nenhuma meta cadastrada ainda.</p>}</section>
   <section className="mt-6 rounded-2xl border p-6"><h2 className="text-xl font-semibold">Solicitar um encontro</h2>{!active.mentor_id?<p className="mt-3 text-sm opacity-70">A administração ainda precisa vincular um mentor à sua matrícula.</p>:!slots.length?<p className="mt-3 text-sm opacity-70">Seu mentor ainda não liberou horários futuros. Volte mais tarde para consultar a agenda.</p>:<><p className="mt-2 text-sm opacity-70">Escolha um horário disponível nas próximas três semanas. A confirmação consome 1 crédito de mentoria; é necessário ter saldo disponível.</p><div className="mt-4 grid gap-3 sm:grid-cols-2">{slots.map((slot:any)=><form key={slot.value} action={requestMentorshipSession} className="rounded-xl border p-4"><input type="hidden" name="enrollment_id" value={active.id}/><input type="hidden" name="requested_at" value={slot.value}/><p className="font-semibold capitalize">{slot.label}</p><p className="mt-1 text-xs opacity-60">{slot.duration} minutos</p><input name="student_note" maxLength={1000} placeholder="Observação (opcional)" className="mt-3 w-full rounded-lg border bg-transparent p-2 text-sm"/><button disabled={mentorshipBalance < 1} className="mt-3 w-full rounded-lg bg-[#20d6a0] px-3 py-2 text-sm font-bold text-[#06283a] disabled:cursor-not-allowed disabled:opacity-40">Solicitar horário</button></form>)}</div>{mentorshipBalance < 1?<p className="mt-3 text-sm text-amber-600">Você precisa de crédito de mentoria para solicitar um encontro. Consulte Planos e créditos na barra lateral.</p>:null}</>}</section>
   <section className="mt-6 rounded-2xl border p-6"><h2 className="text-xl font-semibold">Minhas solicitações</h2>{requests.length?requests.map((r:any)=><div key={r.id} className="mt-3 rounded-xl border p-4"><p className="font-semibold">{new Date(r.requested_at).toLocaleString("pt-BR",{timeZone:"America/Recife"})}</p><p className="mt-1 text-sm">{r.duration_minutes} minutos · {requestStatus[r.status]||r.status}</p>{r.status==="pending"&&Date.parse(r.requested_at)>Date.now()?<BookingControls service="request" id={r.id} options={slots.map((slot:any)=>({value:slot.value,label:slot.label}))}/>:null}{r.mentor_note?<p className="mt-2 text-sm opacity-75">Resposta do mentor: {r.mentor_note}</p>:null}</div>):<p className="mt-3 text-sm opacity-70">Você ainda não solicitou encontros.</p>}</section>
   <section id="encontros" className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"><p className="text-xs font-bold uppercase tracking-wider text-[#397d83]">Agenda individual</p><h2 className="mt-1 text-xl font-semibold">Encontros confirmados</h2>{sessions.length?sessions.map(x=><div key={x.id} className="mt-3 rounded-xl border p-4"><p className="font-semibold">{new Date(x.scheduled_at).toLocaleString("pt-BR",{timeZone:"America/Recife"})}</p><p className="text-sm">{x.duration_minutes} minutos · {x.status}</p>{x.status==="scheduled"&&Date.parse(x.scheduled_at)>Date.now()?<BookingControls service="mentorship" id={x.id} options={slots.map((slot:any)=>({value:slot.value,label:slot.label}))}/>:null}{x.status==="scheduled"&&!x.meeting_url?<MeetingButton service="mentorship" id={x.id}/>:null}{x.status==="scheduled"&&x.meeting_url?<a className="text-sm underline" href={x.meeting_url} target="_blank" rel="noreferrer">Acessar encontro</a>:null}</div>):<p className="mt-3">Seus encontros aparecerão aqui.</p>}</section>
  </>}
 </div></main>;
}
