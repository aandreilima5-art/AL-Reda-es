import { getRequestRoleProfile } from "@/lib/workspace-context";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";
import WeeklySchedules, { MONITORIA_DAYS, type Subject, type WeeklySchedule } from "@/components/monitoria/weekly-schedules";
import { MONITORIA_AREAS } from "@/lib/monitoria/areas";
import { setMonitorAccess, adminSaveSchedule, setSubjectArea } from "./actions";
import SubjectAssignment from "./subject-assignment";

const days=MONITORIA_DAYS;
const field="mt-1 w-full rounded-xl border border-white/10 bg-[#0a2032] px-3 py-3 text-sm text-white";
const button="rounded-xl bg-[#20d6a0] px-4 py-3 text-sm font-bold text-[#08283a]";

export default async function AdminMonitors({searchParams}:{searchParams:Promise<{profile?:string;saved?:string;error?:string}>}) {
  const params=await searchParams,s=await createSupabaseServerClient();
  const user=await getRequestUser();
  if(!user)redirect("/login");
  const admin=await getRequestRoleProfile(user.id);
  if(admin?.role!=="admin")redirect("/");
  const [{data:profiles,error:pError},{data:monitors,error:mError},{data:subjects,error:dError},{data:links,error:lError},{data:schedules,error:sError}]=await Promise.all([
    s.from("profiles").select("id,full_name,role").order("full_name"),
    s.from("interactive_monitor_profiles").select("profile_id,is_enabled"),
    s.from("private_lesson_subjects").select("id,name,monitoring_area").eq("is_active",true).order("name"),
    s.from("interactive_monitor_subjects").select("monitor_id,subject_id"),
    s.from("interactive_monitor_weekly_schedules").select("*")
  ]);
  const selected=profiles?.find(p=>p.id===params.profile);
  const access=monitors?.find(m=>m.profile_id===selected?.id);
  const selectedSubjects=(subjects||[]).filter(d=>links?.some(l=>l.monitor_id===selected?.id&&l.subject_id===d.id));
  const selectedSchedules=(schedules||[]).filter(w=>w.monitor_id===selected?.id) as WeeklySchedule[];
  return <main className="min-h-screen bg-[#071827] px-5 py-9 text-white"><div className="mx-auto max-w-6xl">
    <Link href="/admin" className="text-sm font-semibold text-[#69f0c4]">← Administração</Link>
    <div data-rsa-page-title="cluster"><h1 className="mt-5 text-3xl font-black">Gestão de monitores</h1>
    <p className="mt-2 text-sm text-slate-400">Habilite contas para a monitoria interativa, vincule disciplinas e configure a agenda semanal.</p></div><Link href="/admin/duvidas" className="mt-4 inline-flex rounded-xl border border-white/10 px-4 py-2.5 text-sm font-bold text-[#69f0c4]">Acompanhar central de dúvidas →</Link>
    <Link href="/admin/monitores/configuracao" className="ml-2 mt-4 inline-flex rounded-xl border border-white/10 px-4 py-2.5 text-sm font-bold text-[#69f0c4]">Configurar regras de monitoria →</Link>
    {params.saved?<p role="status" className="mt-4 rounded-xl bg-emerald-500/15 p-4 text-emerald-200">Alterações salvas.</p>:null}
    {params.error||pError||mError||dError||lError||sError?<p role="alert" className="mt-4 rounded-xl bg-red-500/15 p-4 text-sm text-red-200">Não foi possível carregar ou salvar os dados. Confira os vínculos e a migration da área do monitor.</p>:null}
    <div className="mt-6 grid gap-3 sm:grid-cols-2"><div className="rounded-2xl border border-white/10 bg-[#10283d] p-5"><p className="text-xs text-slate-400">Monitores habilitados</p><p className="mt-2 text-3xl font-black text-[#69f0c4]">{(monitors||[]).filter(m=>m.is_enabled).length}</p></div><div className="rounded-2xl border border-white/10 bg-[#10283d] p-5"><p className="text-xs text-slate-400">Agendas recorrentes ativas</p><p className="mt-2 text-3xl font-black text-violet-300">{(schedules||[]).filter(w=>w.is_active&&monitors?.some(m=>m.profile_id===w.monitor_id&&m.is_enabled)).length}</p></div></div>
    <section className="mt-6 rounded-2xl border border-white/10 bg-[#10283d] p-5"><h2 className="text-lg font-bold">Selecionar conta</h2>
      <form method="get" className="mt-3 flex flex-wrap items-end gap-3"><label className="min-w-0 flex-1 text-xs text-slate-400">Conta<select name="profile" required defaultValue={selected?.id||""} className={field}><option value="">Escolha uma pessoa</option>{(profiles||[]).map(p=><option key={p.id} value={p.id}>{p.full_name||"Conta sem nome"} · {p.role} · {p.id.slice(0,8)}</option>)}</select></label><button className={button}>Editar acesso</button></form>
      {selected?<form action={setMonitorAccess} className="mt-6 border-t border-white/10 pt-5"><input type="hidden" name="profile_id" value={selected.id}/><h3 className="font-bold">{selected.full_name||"Conta sem nome"}</h3><label className="mt-4 flex items-center gap-2 text-sm"><input type="checkbox" name="enabled" defaultChecked={access?.is_enabled??true}/> Habilitar área do monitor</label>
      <p className="mt-4 text-sm font-bold">Disciplinas atribuídas</p><SubjectAssignment key={selected.id+":"+selectedSubjects.map(d=>d.id).join(",")} subjects={subjects||[]} initial={selectedSubjects.map(d=>d.id)}/>
      <Link href="/admin/professores/disciplinas" className="mt-3 block text-xs font-semibold text-[#69f0c4]">Gerenciar catálogo compartilhado de disciplinas</Link><button className={"mt-4 "+button}>Salvar acesso e disciplinas</button></form>:null}
    </section>
    {selected&&access?.is_enabled&&selectedSubjects.length?<section className="mt-5 rounded-2xl border border-white/10 bg-[#10283d] p-5"><h2 className="text-lg font-bold">Cronograma semanal de {selected.full_name||"monitor"}</h2><WeeklySchedules subjects={selectedSubjects as Subject[]} schedules={selectedSchedules} action={adminSaveSchedule} profileId={selected.id}/><p className="mt-3 text-xs text-slate-400">Os horários são independentes e sessões com perguntas enviadas preservam o horário original.</p></section>:null}
    <section className="mt-6 rounded-2xl border border-white/10 bg-[#10283d] p-5"><h2 className="text-lg font-bold">Organização das quatro áreas</h2><p className="mt-2 text-sm text-slate-400">Defina em qual módulo cada disciplina do catálogo será exibida. As aulas particulares e os créditos existentes não são alterados.</p><div className="mt-4 grid gap-3 md:grid-cols-2">{(subjects||[]).map(d=><form key={d.id} action={setSubjectArea} className="flex flex-wrap items-end gap-2 rounded-xl border border-white/10 p-3"><input type="hidden" name="subject_id" value={d.id}/><input type="hidden" name="profile_id" value={selected?.id||""}/><label className="flex-1 text-sm font-bold">{d.name}<select name="area" required defaultValue={d.monitoring_area||""} className={field}><option value="">Selecione a área</option>{MONITORIA_AREAS.map(a=><option key={a.id} value={a.id}>{a.label}</option>)}</select></label><button className={button}>Salvar</button></form>)}</div></section>
    <section className="mt-6 rounded-2xl border border-white/10 bg-[#10283d] p-5"><h2 className="text-lg font-bold">Monitores cadastrados</h2><div className="mt-4 divide-y divide-white/10">{(monitors||[]).map(m=>{const p=profiles?.find(x=>x.id===m.profile_id);const ds=(subjects||[]).filter(d=>links?.some(l=>l.monitor_id===m.profile_id&&l.subject_id===d.id));const w=(schedules||[]).filter(x=>x.monitor_id===m.profile_id&&x.is_active);return <div key={m.profile_id} className="flex flex-wrap items-center justify-between gap-3 py-4"><div><p className="font-semibold">{p?.full_name||"Monitor"} <span className={"ml-2 text-xs "+(m.is_enabled?"text-[#69f0c4]":"text-slate-400")}>{m.is_enabled?"Ativo":"Desativado"}</span></p><p className="mt-1 text-xs text-slate-400">{ds.map(d=>d.name).join(", ")||"Sem disciplina"} · {w.length?w.map(x=>((subjects||[]).find(d=>d.id===x.subject_id)?.name||"Disciplina")+" "+days[x.weekday-1]+", "+String(x.starts_local).slice(0,5)).join(" · "):"Sem agenda recorrente"}</p></div><Link className="text-sm font-semibold text-[#69f0c4]" href={"/admin/monitores?profile="+m.profile_id}>Editar</Link></div>})}{!monitors?.length?<p className="text-sm text-slate-400">Nenhum monitor cadastrado.</p>:null}</div></section>
  </div></main>;
}