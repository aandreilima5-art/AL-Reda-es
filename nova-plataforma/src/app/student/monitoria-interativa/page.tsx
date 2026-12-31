import MediaDisplay from "@/components/monitoria/media-display";
import {loadMonitoringMedia} from "@/lib/supabase/monitoring-media";
import MediaComposer from "@/components/monitoria/media-composer";
import TopicPicker from "@/components/monitoria/topic-picker";
import { getRequestRoleProfile } from "@/lib/workspace-context";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, BookOpen, Calculator, CalendarDays, Clock, FlaskConical, Globe2, MessageCircle, PlayCircle, Video, Wallet, FileText, ChevronLeft } from "lucide-react";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";
import { MONITORIA_AREAS, isMonitoriaArea, monitoriaAreaLabel, safeHttps } from "@/lib/monitoria/areas";
import { submitInteractiveQuestion } from "./actions";
import QuestionForm from "../duvidas/question-form";

const root="/student/monitoria-interativa";
const icons={calculator:Calculator,globe:Globe2,flask:FlaskConical,book:BookOpen};
const time=(v:string)=>new Date(v).toLocaleTimeString("pt-BR",{timeZone:"America/Recife",hour:"2-digit",minute:"2-digit"});
const date=(v:string)=>new Date(v).toLocaleDateString("pt-BR",{timeZone:"America/Recife",weekday:"long",day:"2-digit",month:"short"});
const dateKey=(v:string)=>new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Recife",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(v));
type Session = {id:string;subject_id:string|null;title:string;description:string|null;starts_at:string;ends_at:string;status:string;monitoring_area:string|null;subject_label:string|null;meeting_url:string|null;recording_url:string|null;material_url:string|null;profiles?:{full_name:string|null}|{full_name:string|null}[]|null};
type Question = {id:string;topic_label:string|null;question:string;status:string;answer:string|null;created_at:string;interactive_monitoring_sessions?:{title:string;starts_at:string;monitoring_area:string|null}|{title:string;starts_at:string;monitoring_area:string|null}[]|null};
function sessionOf(q:Question){const v=q.interactive_monitoring_sessions;return Array.isArray(v)?v[0]:v;}
function monitorName(s:Session){const v=s.profiles;return (Array.isArray(v)?v[0]?.full_name:v?.full_name)||"Monitor da sessão";}

function SessionCard({session:s,balance,requiresCredit,area,now}:{session:Session;balance:number|null;requiresCredit:boolean;area:string;now:number}) {
 const live=Date.parse(s.starts_at)<=now&&Date.parse(s.ends_at)>now;
 const meeting=safeHttps(s.meeting_url),material=safeHttps(s.material_url);
 return <article className="rounded-2xl border border-white/10 bg-[#10283d] p-5">
   <div className="flex flex-wrap items-center gap-2"><span className={"rounded-full px-3 py-1 text-xs font-semibold "+(live?"bg-emerald-400/15 text-emerald-200":"bg-sky-400/10 text-sky-200")}>{live?"Em andamento":"Agendada"}</span><span className="text-xs text-slate-400">{s.subject_label||monitoriaAreaLabel(s.monitoring_area)}</span></div>
   <h3 className="mt-3 text-lg font-bold">{s.title}</h3>
   <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm text-slate-300"><span className="flex items-center gap-2 capitalize"><CalendarDays size={16}/>{date(s.starts_at)}</span><span className="flex items-center gap-2"><Clock size={16}/>{time(s.starts_at)} – {time(s.ends_at)}</span></div>
   <p className="mt-2 text-xs text-slate-400">Monitor: {monitorName(s)}</p>
   {s.description&&!s.description.startsWith("Disciplina: ")?<p className="mt-3 whitespace-pre-wrap text-sm text-slate-300">{s.description}</p>:null}
   <div className="mt-4 flex flex-wrap gap-2">
     {meeting?<a href={meeting} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-xl bg-[#20d6a0] px-4 py-3 text-sm font-bold text-[#08283a]"><Video size={17}/> {live?"Entrar na monitoria":"Abrir link da monitoria"}</a>:<p className="rounded-lg bg-[#0b2033] p-3 text-xs text-slate-400">O monitor publicará o link da transmissão aqui.</p>}
     {material?<a href={material} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-xl border border-white/10 px-4 py-3 text-sm font-semibold"><FileText size={16}/> Material</a>:null}
   </div>
   {!live?<details className="mt-4 rounded-xl border border-white/10 bg-[#0b2033] p-3"><summary className="cursor-pointer text-sm font-semibold text-[#69f0c4]">Enviar dúvida para esta sessão{requiresCredit?" · 1 crédito":""}</summary>
       <form action={submitInteractiveQuestion} className="mt-3">
        <input type="hidden" name="session_id" value={s.id}/><input type="hidden" name="area" value={area}/>
        <TopicPicker subject={s.subject_id} field="topic_label"/><label className="mt-2 block text-xs font-semibold text-slate-300">Sua pergunta<textarea name="question" maxLength={2000} rows={3} placeholder="Qual questão ou assunto você quer que o monitor explique?" className="mt-2 w-full rounded-xl border border-white/10 bg-[#10283d] p-3 text-sm text-white"/></label>
        <MediaComposer disabled={requiresCredit&&(balance===null||balance<1)}/><button disabled={requiresCredit&&(balance===null||balance<1)} className="mt-3 w-full rounded-lg bg-[#7656a8] px-4 py-3 text-sm font-bold text-white disabled:opacity-45">Enviar pergunta{requiresCredit?" · 1 crédito":""}</button>
        {requiresCredit&&balance!==null&&balance<1?<p className="mt-2 text-xs text-amber-200">Sem créditos para envio. Você ainda pode assistir gratuitamente.</p>:null}
       </form>
    </details>:<p className="mt-3 text-xs text-slate-400">O prazo para enviar dúvidas antecipadas foi encerrado.</p>}
 </article>;
}

export default async function StudentInteractiveMonitoringPage({searchParams}:{searchParams:Promise<{area?:string;sent?:string;error?:string;doubtSent?:string}>}) {
 const params=await searchParams,s=await createSupabaseServerClient();
 const user=await getRequestUser();if(!user)redirect("/login");
 const profile=await getRequestRoleProfile(user.id);if(profile?.role!=="student")redirect("/");
 const area=isMonitoriaArea(params.area)?params.area:null;
 const current=MONITORIA_AREAS.find(a=>a.id===area);
 const now=Date.now(),nowIso=new Date(now).toISOString();
 const {error:syncError}=await s.rpc("sync_interactive_monitoring_weekly_sessions");
 const [sessionsResult,ledgerResult,questionResult,recordingResult,subjectResult,catalogResult]=await Promise.all([
  s.from("interactive_monitoring_sessions").select("id,title,description,starts_at,ends_at,status,subject_id,monitoring_area,subject_label,meeting_url,recording_url,material_url,profiles:created_by(full_name)").eq("status","scheduled").gt("ends_at",nowIso).order("starts_at"),
  s.from("interactive_monitoring_wallet_transactions").select("amount_delta").eq("student_id",user.id),
  s.from("interactive_monitoring_questions").select("id,question,status,answer,topic_label,created_at,interactive_monitoring_sessions(title,starts_at,monitoring_area)").eq("student_id",user.id).order("created_at",{ascending:false}).limit(100),
  area?s.from("interactive_monitoring_sessions").select("id,title,description,starts_at,ends_at,status,subject_id,monitoring_area,subject_label,meeting_url,recording_url,material_url").eq("monitoring_area",area).neq("status","cancelled").lte("ends_at",nowIso).or("recording_url.not.is.null,material_url.not.is.null").order("starts_at",{ascending:false}).limit(30):Promise.resolve({data:[],error:null}),
  area?s.rpc("list_general_question_subjects"):Promise.resolve({data:[],error:null}),
  area?s.from("private_lesson_subjects").select("id,monitoring_area").eq("monitoring_area",area).eq("is_active",true):Promise.resolve({data:[],error:null})
 ]);
 const sessions=(sessionsResult.data||[]) as unknown as Session[];
 const questions=(questionResult.data||[]) as unknown as Question[];
 const media=await loadMonitoringMedia(s,"interactive",questions.map(q=>q.id));
 const recordings=(recordingResult.data||[]) as unknown as Session[];
 const {data:settings,error:settingsError}=await s.from("monitoring_service_settings").select("interactive_requires_credit").eq("singleton",true).single();
 const requiresCredit=settingsError?true:!!settings?.interactive_requires_credit;
 const balance=ledgerResult.error?null:(ledgerResult.data||[]).reduce((n,row)=>n+Number(row.amount_delta),0);
 const visible=area?sessions.filter(x=>x.monitoring_area===area):sessions;
 const legacy=sessions.filter(x=>!isMonitoriaArea(x.monitoring_area));
 const areaQuestions=area?questions.filter(q=>sessionOf(q)?.monitoring_area===area):questions;
 const subjects=(subjectResult.data||[] as {id:string;name:string}[]).filter((d:{id:string})=>(catalogResult.data||[]).some(c=>c.id===d.id));
 const groups=new Map<string,Session[]>();visible.filter(s=>area||isMonitoriaArea(s.monitoring_area)).forEach(x=>{const key=dateKey(x.starts_at);groups.set(key,[...(groups.get(key)||[]),x]);});
 return <main className="min-h-screen bg-[#071827] px-4 py-8 text-slate-100 sm:px-8">
 <div className="mx-auto max-w-7xl">
   <Link href={area?root:"/student"} className="inline-flex items-center gap-1 text-sm font-semibold text-[#69f0c4]"><ChevronLeft size={16}/>{area?"Todas as áreas":"Área do aluno"}</Link>
   <section data-rsa-page-title="group" className="mt-5 flex flex-wrap items-center justify-between gap-5 rounded-[2rem] border border-white/10 bg-gradient-to-br from-[#123c48] via-[#102c42] to-[#292647] p-6 sm:p-9">
    <div><h1 className="text-3xl font-black sm:text-4xl">{current?current.label:"Monitoria"}</h1><p className="mt-3 max-w-2xl text-sm leading-6 text-slate-300">{current?"Consulte o cronograma, participe dos encontros ao vivo e acompanhe suas dúvidas.":"Escolha uma das quatro áreas para acompanhar as monitorias interativas, tirar dúvidas e consultar a programação."}</p></div>
   </section>
   <Link href="/student/monitoria-individual" className="mt-4 flex items-center justify-between rounded-2xl border border-[#69f0c4]/35 bg-[#10283d] p-5 font-bold text-[#69f0c4]">Agendar monitoria individual · 30 min <ArrowRight size={20}/></Link>
   {params.sent?<p role="status" className="mt-4 rounded-xl bg-emerald-500/15 p-4 text-sm text-emerald-200">Pergunta enviada para a sessão.{requiresCredit?" Um crédito foi utilizado.":" Sem consumo de crédito."}</p>:null}
   {params.doubtSent?<p role="status" className="mt-4 rounded-xl bg-emerald-500/15 p-4 text-sm text-emerald-200">Dúvida enviada à central da disciplina.</p>:null}
   {params.error?<p role="alert" className="mt-4 rounded-xl bg-red-500/15 p-4 text-sm text-red-200">Não foi possível enviar. Confira a pergunta, as regras de envio e o horário da sessão.</p>:null}
   {sessionsResult.error||(requiresCredit&&ledgerResult.error)||settingsError||syncError?<p role="alert" className="mt-4 rounded-xl bg-amber-500/15 p-4 text-sm text-amber-200">Parte da programação ou dos créditos não pôde ser carregada. Tente novamente.</p>:null}
   <nav aria-label="Áreas de monitoria" className={"mt-6 grid gap-3 "+(area?"grid-cols-2 xl:grid-cols-4":"sm:grid-cols-2 xl:grid-cols-4")}>
    {MONITORIA_AREAS.map(a=>{const Icon=icons[a.icon];const next=sessions.find(x=>x.monitoring_area===a.id);return <Link key={a.id} href={root+"?area="+a.id} aria-current={area===a.id?"page":undefined} className={"group rounded-2xl border bg-[#10283d] p-4 transition hover:border-[#69f0c4] sm:p-5 "+(area===a.id?"border-[#69f0c4] ring-1 ring-[#69f0c4]/40":a.border)}>
     <div className="flex items-center justify-between gap-2"><span className={"inline-flex rounded-xl p-3 "+a.tint+" "+a.text}><Icon size={22}/></span><ArrowRight size={18} className="text-slate-400 group-hover:text-[#69f0c4]"/></div><h2 className="mt-3 text-lg font-bold">{a.label}</h2>{!area?<p className="mt-1 min-h-10 text-xs leading-5 text-slate-400">{a.description}</p>:null}<p className={"mt-3 text-xs font-semibold capitalize "+a.text}>{next?date(next.starts_at)+" · "+time(next.starts_at):"Sem sessão publicada"}</p>
    </Link>})}
   </nav>
   {area?<nav aria-label="Seções do módulo" className="mt-5 flex flex-wrap gap-2 text-sm font-semibold">{[["cronograma","Cronograma"],["gravacoes","Gravações e materiais"],["central","Central de dúvidas"],["perguntas","Minhas perguntas"]].map(([id,label])=><a key={id} href={"#"+id} className="rounded-full border border-white/10 px-4 py-2 hover:bg-white/10">{label}</a>)}</nav>:null}
   <section id="cronograma" className="mt-8 scroll-mt-24">
     <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-bold">{current?"Cronograma de "+current.label:"Cronograma geral"}</h2><p className="mt-1 text-sm text-slate-400">Próximas sessões publicadas · horário de Recife</p></div><span className="inline-flex items-center gap-2 rounded-lg bg-[#20d6a0]/10 px-3 py-2 text-xs text-[#69f0c4]"><CalendarDays size={16}/> {visible.filter(x=>area||isMonitoriaArea(x.monitoring_area)).length} sessões</span></div>
     {!groups.size?<p className="mt-4 rounded-2xl border border-dashed border-white/15 p-6 text-sm text-slate-400">Nenhum encontro publicado {current?"nesta área":"no momento"}. O cronograma será atualizado quando o monitor configurar os horários.</p>:<div className="mt-4 space-y-4">{[...groups].map(([key,items])=><div key={key} className="rounded-2xl border border-white/10 bg-[#0b2033] p-4 sm:p-5"><h3 className="mb-3 text-sm font-bold capitalize text-slate-300">{date(items[0].starts_at)}</h3>{area?<div className="grid gap-3 lg:grid-cols-2">{items.map(x=><SessionCard key={x.id+"-"+(questions[0]?.id||"")} session={x} balance={balance} requiresCredit={requiresCredit} area={area} now={now}/>)}</div>:<div className="grid gap-2">{items.map(x=><Link key={x.id} href={root+"?area="+x.monitoring_area+"#cronograma"} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#10283d] p-3 hover:border-[#69f0c4]"><div><p className="text-xs font-bold text-[#69f0c4]">{monitoriaAreaLabel(x.monitoring_area)} · {time(x.starts_at)}–{time(x.ends_at)}</p><p className="mt-1 text-sm font-semibold">{x.title}</p></div><ArrowRight size={16} className="text-slate-400"/></Link>)}</div>}</div>)}</div>}
   </section>
   {!area&&legacy.length?<details className="mt-6 rounded-2xl border border-white/10 bg-[#10283d] p-5"><summary className="cursor-pointer text-sm font-bold">Sessões anteriores sem área definida ({legacy.length})</summary><p className="mt-2 text-xs text-slate-400">Mantivemos os encontros já publicados para não perder perguntas ou créditos.</p><div className="mt-4 grid gap-3 lg:grid-cols-2">{legacy.map(x=><SessionCard key={x.id+"-"+(questions[0]?.id||"")} session={x} balance={balance} requiresCredit={requiresCredit} area="" now={now}/>)}</div></details>:null}
   {area?<><section id="gravacoes" className="mt-8 scroll-mt-24"><h2 className="text-xl font-bold">Gravações e materiais</h2>{recordingResult.error?<p className="mt-4 text-sm text-amber-200">Não foi possível consultar as gravações.</p>:!recordings.length?<p className="mt-4 rounded-xl border border-dashed border-white/10 p-5 text-sm text-slate-400">Nenhuma gravação ou material publicado nesta área.</p>:<div className="mt-4 grid gap-3 sm:grid-cols-2">{recordings.map(x=><article key={x.id} className="rounded-2xl border border-white/10 bg-[#10283d] p-5"><p className="text-xs capitalize text-slate-400">{date(x.starts_at)} · {x.subject_label}</p><h3 className="mt-2 font-bold">{x.title}</h3><div className="mt-3 flex flex-wrap gap-2">{safeHttps(x.recording_url)?<a href={safeHttps(x.recording_url)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-lg bg-[#20d6a0] px-4 py-2 text-sm font-bold text-[#08283a]"><PlayCircle size={16}/> Assistir gravação</a>:null}{safeHttps(x.material_url)?<a href={safeHttps(x.material_url)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-lg border border-white/10 px-4 py-2 text-sm font-semibold"><FileText size={16}/> Material complementar</a>:null}</div></article>)}</div>}</section>
    <section id="central" className="mt-8 scroll-mt-24 rounded-2xl border border-white/10 bg-[#10283d] p-5 sm:p-7"><h2 className="flex items-center gap-2 text-xl font-bold"><MessageCircle size={20}/> Central de dúvidas</h2><p className="mt-2 text-sm text-slate-400">Envie uma dúvida avulsa para os monitores desta área. É diferente de reservar uma pergunta para uma sessão ao vivo.</p>{subjectResult.error||catalogResult.error?<p className="mt-4 text-sm text-amber-200">Não foi possível consultar as disciplinas.</p>:subjects.length?<QuestionForm subjects={subjects} returnArea={area}/>:<p className="mt-4 text-sm text-slate-400">Nenhuma disciplina desta área tem monitores disponíveis para responder no momento.</p>}<Link href="/student/duvidas" className="mt-4 block text-sm font-semibold text-[#69f0c4]">Acompanhar minhas dúvidas avulsas →</Link></section></>:null}
   <section id="perguntas" className="mt-8 scroll-mt-24 pb-10"><h2 className="text-xl font-bold">Minhas perguntas das sessões</h2>{questionResult.error?<p className="mt-3 text-sm text-amber-200">Não foi possível carregar suas perguntas.</p>:!areaQuestions.length?<p className="mt-4 rounded-xl border border-dashed border-white/10 p-5 text-sm text-slate-400">Você ainda não enviou perguntas {area?"para esta área":"para uma sessão"}.</p>:<div className="mt-4 space-y-3">{areaQuestions.map(q=><article key={q.id} className="rounded-xl border border-white/10 bg-[#10283d] p-4"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs font-semibold text-[#69f0c4]">{sessionOf(q)?.title||"Sessão"} · {monitoriaAreaLabel(sessionOf(q)?.monitoring_area)}</p><span className={"rounded-full px-3 py-1 text-xs font-semibold "+(q.status==="answered"?"bg-emerald-400/15 text-emerald-200":"bg-amber-300/10 text-amber-200")}>{q.status==="answered"?"Respondida":"Aguardando resposta"}</span></div><p className="mt-3 whitespace-pre-wrap text-sm text-slate-300">{q.question}</p>{q.topic_label&&<p className="mt-1 text-xs font-semibold">{q.topic_label}</p>}<MediaDisplay media={media} id={q.id} side="question"/>{q.answer?<div className="mt-3 rounded-xl bg-[#20d6a0]/10 p-4"><p className="text-xs font-bold text-[#69f0c4]">Resposta do monitor</p><p className="mt-2 whitespace-pre-wrap text-sm">{q.answer}</p><MediaDisplay media={media} id={q.id} side="answer"/></div>:null}</article>)}</div>}</section>
 </div></main>;
}
