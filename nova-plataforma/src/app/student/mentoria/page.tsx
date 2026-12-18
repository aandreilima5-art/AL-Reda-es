import Link from "next/link";
import {redirect} from "next/navigation";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {requestMentorshipSession} from "./actions";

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


const STUDY_DAYS=["Domingo","Segunda","Terça","Quarta","Quinta","Sexta","Sábado"];
const STUDY_SHORT=["Dom","Seg","Ter","Qua","Qui","Sex","Sáb"];
const STUDY_TIMES=Array.from({length:34},(_,i)=>{const m=300+i*30;return String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0")});
function StudentWeeklyStudyCalendar({items}:{items:any[]}){
 const today=new Date().getDay(),byDay=STUDY_DAYS.map((_,d)=>items.filter(x=>x.weekday===d).sort((a,b)=>String(a.starts_at).localeCompare(String(b.starts_at))));
 const slot=(day:number,time:string)=>items.find(x=>x.weekday===day&&String(x.starts_at).slice(0,5)<=time&&String(x.ends_at).slice(0,5)>time);
 const subjects=Array.from(new Set(items.map(x=>x.subject).filter(Boolean)));
 return <section className="mt-6 overflow-hidden rounded-3xl border border-[#dfe4f2] bg-white shadow-[0_12px_35px_rgba(39,55,95,0.07)]">
 <div className="bg-gradient-to-r from-[#172c52] via-[#263d69] to-[#51447d] p-5 text-white sm:p-6"><p className="text-xs font-bold uppercase tracking-[0.18em] text-[#c7d4f4]">Seu planejamento</p><h2 className="mt-1 text-2xl font-bold">Calendário de estudos</h2><p className="mt-1 text-sm text-[#e0e7f7]">Sua rotina organizada pelo mentor, com visão semanal e agenda detalhada por dia.</p><div className="mt-5 grid max-w-lg grid-cols-3 gap-2">{[[items.length,"Atividades"],[byDay.filter(x=>x.length).length+"/7","Dias ativos"],[subjects.length,"Disciplinas"]].map(([v,l])=><div key={String(l)} className="rounded-xl border border-white/10 bg-white/10 p-3"><p className="text-[10px] uppercase tracking-wide text-[#d2dcf3]">{l}</p><p className="mt-1 text-2xl font-bold">{v}</p></div>)}</div></div>
 <div className="p-4 sm:p-6">{items.length?<><div className="overflow-x-auto rounded-2xl border border-[#e4e8f2]"><table className="w-full min-w-[760px] border-collapse text-center text-xs"><thead><tr className="bg-[#f4f5fb] text-[#465779]"><th className="sticky left-0 z-10 bg-[#f4f5fb] px-3 py-3 text-left">Horário</th>{STUDY_SHORT.map((d,i)=><th key={d} className={"px-2 py-3 "+(i===today?"text-[#765bb0]":"")}>{d}{i===today?" · hoje":""}</th>)}</tr></thead><tbody>{STUDY_TIMES.map((time,i)=><tr key={time} className={i%2===0?"bg-white":"bg-[#fafbfe]"}><th className="sticky left-0 z-[1] border-t border-[#edf0f6] bg-[#f7f8fc] px-3 py-2 text-left font-semibold text-[#71809c]">{time}</th>{STUDY_DAYS.map((_,day)=>{const x=slot(day,time),starts=x&&String(x.starts_at).slice(0,5)===time;return <td key={day} className="h-11 min-w-[88px] border-l border-t border-[#edf0f6] p-1">{x?<div title={[x.subject,x.activity,x.notes].filter(Boolean).join(" · ")} className={"h-full rounded-lg px-1.5 py-1 text-left "+(day===today?"bg-[#eee9fb] text-[#624a98]":"bg-[#eaf0ff] text-[#3e5688]")}>{starts?<><p className="truncate font-bold">{x.subject}</p>{x.activity?<p className="truncate text-[10px] opacity-80">{x.activity}</p>:null}</>:null}</div>:null}</td>})}</tr>)}</tbody></table></div>
 <div className="mt-5"><h3 className="text-sm font-bold text-[#344361]">Agenda por dia</h3><p className="mt-1 text-xs text-[#7b879d]">Abra um dia para consultar horários, conteúdos e orientações.</p><div className="mt-3 grid gap-2 sm:grid-cols-2">{STUDY_DAYS.map((day,i)=><details key={day} open={i===today&&byDay[i].length>0} className="group rounded-xl border border-[#e4e8f2] bg-[#fbfcff]"><summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3"><span className="font-semibold text-[#344361]">{day}{i===today?<span className="ml-2 rounded-full bg-[#f0ebfb] px-2 py-1 text-[10px] text-[#7058a8]">Hoje</span>:null}</span><span className="text-xs text-[#7b879d]">{byDay[i].length} atividade(s)　⌄</span></summary><div className="space-y-2 border-t border-[#edf0f6] p-3">{byDay[i].length?byDay[i].map((x,j)=><div key={j} className="flex gap-3 rounded-lg bg-white p-3"><div className="min-w-[88px] rounded-lg bg-[#eee9fb] px-2 py-2 text-center text-xs font-bold text-[#624a98]"><p>{String(x.starts_at).slice(0,5)}</p><p className="mt-1 opacity-60">até {String(x.ends_at).slice(0,5)}</p></div><div><p className="font-semibold text-[#273854]">{x.subject}</p>{x.activity?<p className="mt-1 text-sm text-[#65728b]">{x.activity}</p>:null}{x.notes?<p className="mt-1 text-xs text-[#8791a5]">{x.notes}</p>:null}</div></div>):<p className="px-2 py-3 text-sm text-[#7b879d]">Nenhuma atividade programada.</p>}</div></details>)}</div></div><p className="mt-4 text-xs text-[#77839a]">Blocos de 30 minutos · faixa de 05h a 22h · horário de Brasília.</p></>:<div className="rounded-2xl border border-dashed border-[#d8deec] bg-[#fafbfe] px-5 py-10 text-center"><div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#f0ebfb] text-2xl text-[#8068b4]">✦</div><h3 className="mt-3 font-semibold text-[#344361]">Seu calendário está sendo preparado</h3><p className="mt-1 text-sm text-[#7b879d]">Assim que seu mentor publicar sua rotina, ela aparecerá aqui.</p></div>}</div></section>;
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
  <h1 className="mt-2 text-3xl font-bold tracking-tight">Minha mentoria</h1>
  <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">Seu espaço de acompanhamento: consulte sua rotina, acompanhe suas metas e organize os próximos encontros com seu mentor.</p>
  <section className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
   <div className="rounded-2xl border border-slate-200 bg-gradient-to-br from-[#edf2ff] to-white p-4"><p className="text-xs font-semibold uppercase tracking-wide text-[#5369a5]">Metas concluídas</p><p className="mt-2 text-3xl font-bold text-slate-900">{goals.filter(g=>g.status==="completed").length}<span className="ml-1 text-sm font-medium text-slate-400">/ {goals.length}</span></p><p className="mt-1 text-xs text-slate-500">Objetivos alcançados</p></div>
   <div className="rounded-2xl border border-slate-200 bg-gradient-to-br from-[#f3edff] to-white p-4"><p className="text-xs font-semibold uppercase tracking-wide text-[#8068b4]">Em andamento</p><p className="mt-2 text-3xl font-bold text-slate-900">{goals.filter(g=>g.status==="in_progress"||g.status==="pending").length}</p><p className="mt-1 text-xs text-slate-500">Metas para trabalhar</p></div>
   <div className="rounded-2xl border border-slate-200 bg-gradient-to-br from-[#eaf7f6] to-white p-4"><p className="text-xs font-semibold uppercase tracking-wide text-[#397d83]">Rotina semanal</p><p className="mt-2 text-3xl font-bold text-slate-900">{schedule.length}</p><p className="mt-1 text-xs text-slate-500">Blocos publicados pelo mentor</p></div>
   <div className="rounded-2xl border border-slate-200 bg-gradient-to-br from-[#fff4e9] to-white p-4"><p className="text-xs font-semibold uppercase tracking-wide text-[#a66c37]">Próximos encontros</p><p className="mt-2 text-3xl font-bold text-slate-900">{sessions.filter(x=>x.status==="scheduled"&&new Date(x.scheduled_at)>new Date()).length}</p><p className="mt-1 text-xs text-slate-500">Sessões agendadas</p></div>
  </section>
  <nav className="mt-4 flex flex-wrap gap-2 text-sm"><a href="#calendario" className="rounded-full border border-[#d9dff0] bg-white px-4 py-2 font-medium text-[#5369a5]">Meu calendário ↓</a><a href="#metas" className="rounded-full border border-[#d9dff0] bg-white px-4 py-2 font-medium text-[#8068b4]">Metas e tarefas ↓</a><a href="#encontros" className="rounded-full border border-[#d9dff0] bg-white px-4 py-2 font-medium text-[#397d83]">Encontros ↓</a></nav>
  <section className="mt-6 rounded-2xl border border-[#20d6a0]/30 bg-[#20d6a0]/10 p-5"><p className="text-sm opacity-75">Saldo exclusivo de mentoria</p><p className="mt-1 text-3xl font-bold">{mentorshipBalance} créditos</p><p className="mt-1 text-xs opacity-70">Cada sessão confirmada utiliza 1 crédito. Se o mentor cancelar, o crédito retorna automaticamente.</p><Link href="/planos" className="mt-3 inline-flex rounded-lg bg-[#20d6a0] px-4 py-2 text-sm font-bold text-[#06283a]">Comprar créditos de mentoria</Link>{creditError?<p className="mt-2 text-xs text-red-500">Não foi possível carregar o extrato.</p>:null}</section>
  <section className="mt-4 rounded-2xl border p-5"><h2 className="font-semibold">Extrato de créditos de mentoria</h2>{(creditRows||[]).length?(creditRows||[]).map((row:any,index:number)=><div key={index} className="flex flex-wrap justify-between gap-2 border-b py-3 text-sm last:border-0"><div><p>{row.description}</p><p className="text-xs opacity-60">{new Date(row.created_at).toLocaleString("pt-BR",{timeZone:"America/Recife"})}</p></div><strong className={Number(row.amount_delta)>0?"text-emerald-500":"text-red-400"}>{Number(row.amount_delta)>0?"+":""}{row.amount_delta}</strong></div>):<p className="mt-2 text-sm opacity-70">Nenhuma movimentação registrada.</p>}</section>
  {error?<p className="mt-5">Não foi possível carregar sua mentoria: {error.message}</p>:!active?<section className="mt-8 rounded-2xl border p-8"><h2 className="text-xl font-semibold">Você ainda não tem uma mentoria ativa</h2><p className="mt-2">Quando a equipe liberar sua matrícula, seu plano de acompanhamento aparecerá aqui.</p><Link href="/mentoria" className="mt-5 inline-flex rounded-xl bg-[#20d6a0] px-5 py-3 font-bold text-[#06283a]">Conhecer a mentoria</Link></section>:<>
   <section className="mt-8 rounded-2xl border p-6"><p className="text-sm text-[#20d6a0]">PLANO ATIVO</p><h2 className="mt-2 text-2xl font-bold">{(active.mentorship_plans as any)?.title||"Mentoria individual"}</h2><p className="mt-2">{(active.mentorship_plans as any)?.description}</p><p className="mt-4 text-sm">Mentor: {(active.mentors as any)?.full_name||"Em definição"}</p></section>
   <div id="calendario"><StudentWeeklyStudyCalendar items={schedule}/></div>
   <section className="mt-6 rounded-2xl border p-6"><h2 className="text-xl font-semibold">Meu plano de estudos</h2>{study?<><h3 className="mt-3 font-semibold">{study.title}</h3><p className="mt-2 whitespace-pre-wrap">{study.objective}</p><p className="mt-3 whitespace-pre-wrap">{study.content}</p></>:<p className="mt-3">Seu mentor ainda está preparando seu plano de estudos.</p>}</section>
   <section id="metas" className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"><div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-xs font-bold uppercase tracking-wider text-[#8068b4]">Evolução pessoal</p><h2 className="mt-1 text-xl font-semibold">Metas e tarefas</h2></div><span className="rounded-full bg-[#f2edff] px-3 py-1 text-xs font-semibold text-[#7058a8]">{goals.filter(g=>g.status==="completed").length} de {goals.length} concluídas</span></div>{goals.length?goals.map(g=><div key={g.id} className="mt-3 rounded-xl border p-4"><p className="font-semibold">{g.title}</p><p className="text-sm">{g.description}</p><p className="mt-1 text-xs">Prazo: {g.due_date||"A definir"} · {g.status==="completed"?"Concluída":g.status==="not_completed"?"Não cumprida":g.status==="in_progress"?"Em andamento":"Pendente"}</p></div>):<p className="mt-3">Nenhuma meta cadastrada ainda.</p>}</section>
   <section className="mt-6 rounded-2xl border p-6"><h2 className="text-xl font-semibold">Solicitar um encontro</h2>{!active.mentor_id?<p className="mt-3 text-sm opacity-70">A administração ainda precisa vincular um mentor à sua matrícula.</p>:!slots.length?<p className="mt-3 text-sm opacity-70">Seu mentor ainda não liberou horários futuros. Volte mais tarde para consultar a agenda.</p>:<><p className="mt-2 text-sm opacity-70">Escolha um horário disponível nas próximas três semanas. A confirmação consome 1 crédito de mentoria; é necessário ter saldo disponível.</p><div className="mt-4 grid gap-3 sm:grid-cols-2">{slots.map((slot:any)=><form key={slot.value} action={requestMentorshipSession} className="rounded-xl border p-4"><input type="hidden" name="enrollment_id" value={active.id}/><input type="hidden" name="requested_at" value={slot.value}/><p className="font-semibold capitalize">{slot.label}</p><p className="mt-1 text-xs opacity-60">{slot.duration} minutos</p><input name="student_note" maxLength={1000} placeholder="Observação (opcional)" className="mt-3 w-full rounded-lg border bg-transparent p-2 text-sm"/><button disabled={mentorshipBalance < 1} className="mt-3 w-full rounded-lg bg-[#20d6a0] px-3 py-2 text-sm font-bold text-[#06283a] disabled:cursor-not-allowed disabled:opacity-40">Solicitar horário</button></form>)}</div>{mentorshipBalance < 1?<p className="mt-3 text-sm text-amber-600">Você precisa comprar créditos de mentoria antes de solicitar um encontro.</p>:null}</>}</section>
   <section className="mt-6 rounded-2xl border p-6"><h2 className="text-xl font-semibold">Minhas solicitações</h2>{requests.length?requests.map((r:any)=><div key={r.id} className="mt-3 rounded-xl border p-4"><p className="font-semibold">{new Date(r.requested_at).toLocaleString("pt-BR",{timeZone:"America/Recife"})}</p><p className="mt-1 text-sm">{r.duration_minutes} minutos · {requestStatus[r.status]||r.status}</p>{r.mentor_note?<p className="mt-2 text-sm opacity-75">Resposta do mentor: {r.mentor_note}</p>:null}</div>):<p className="mt-3 text-sm opacity-70">Você ainda não solicitou encontros.</p>}</section>
   <section id="encontros" className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"><p className="text-xs font-bold uppercase tracking-wider text-[#397d83]">Agenda individual</p><h2 className="mt-1 text-xl font-semibold">Encontros confirmados</h2>{sessions.length?sessions.map(x=><div key={x.id} className="mt-3 rounded-xl border p-4"><p className="font-semibold">{new Date(x.scheduled_at).toLocaleString("pt-BR",{timeZone:"America/Recife"})}</p><p className="text-sm">{x.duration_minutes} minutos · {x.status}</p>{x.meeting_url?<a className="text-sm underline" href={x.meeting_url} target="_blank" rel="noreferrer">Acessar encontro</a>:null}</div>):<p className="mt-3">Seus encontros aparecerão aqui.</p>}</section>
  </>}
 </div></main>;
}
