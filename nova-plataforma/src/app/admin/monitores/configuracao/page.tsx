import Link from "next/link";
import {redirect} from "next/navigation";
import {createSupabaseServerClient,getRequestUser} from "@/lib/supabase/server";
import {saveMonitoringSettings} from "@/lib/monitoria/individual-actions";
const field="w-full rounded-xl border border-[var(--rsa-line)] bg-[var(--rsa-surface)] p-3 text-sm";
export default async function MonitorSettings({searchParams}:{searchParams:Promise<{erro?:string;ok?:string}>}){
 const q=await searchParams,s=await createSupabaseServerClient(),u=await getRequestUser();if(!u)redirect("/login");
 const {data:p}=await s.from("profiles").select("role").eq("id",u.id).single();if(p?.role!=="admin")redirect("/");
 const {data:c,error}=await s.from("monitoring_service_settings").select("*").eq("singleton",true).single();
 return <main className="mx-auto max-w-3xl space-y-5 p-4 sm:p-8"><Link href="/admin/monitores" className="text-sm text-[var(--rsa-link)]">← Gestão de monitores</Link><h1 data-rsa-page-title="cluster" className="text-3xl font-bold">Regras de monitoria</h1>{q.erro&&<p role="alert">{q.erro}</p>}{q.ok&&<p role="status">Configurações salvas.</p>}
 {error||!c?<p role="alert">Não foi possível carregar as configurações.</p>:<form action={saveMonitoringSettings} className="rsa-work-panel rounded-2xl border border-[var(--rsa-line)] p-5 space-y-4">
 <h2 className="text-xl font-bold">Monitoria interativa</h2><label className="flex gap-2"><input name="requires_credit" type="checkbox" defaultChecked={c.interactive_requires_credit}/> Consumir um crédito por dúvida enviada à sessão</label><label className="block text-sm">Limite semanal de dúvidas<input name="weekly_limit" type="number" min="1" max="1000" placeholder="Sem limite" defaultValue={c.interactive_weekly_limit??""} className={field}/></label><label className="block text-sm">Limite de dúvidas pendentes<input name="pending_limit" type="number" min="1" max="1000" placeholder="Sem limite" defaultValue={c.interactive_pending_limit??""} className={field}/></label>
 <h2 className="border-t border-[var(--rsa-line)] pt-4 text-xl font-bold">Monitoria individual · 30 minutos</h2><label className="block text-sm">Antecedência mínima para cancelamento (horas)<input name="cancel_hours" type="number" min="0" max="168" required defaultValue={c.individual_cancel_hours} className={field}/></label><label className="block text-sm">Limite diário de horários por monitor<input name="daily_limit" type="number" min="1" max="48" required defaultValue={c.individual_daily_limit} className={field}/></label><label className="block text-sm">Remuneração padrão por atendimento realizado (R$)<input name="pay" type="number" min="0" step=".01" required defaultValue={c.individual_default_pay} className={field}/></label><button className="rsa-action rounded-xl px-4 py-3 font-semibold">Salvar regras</button></form>}
 <Link href="/admin/creditos" className="text-[var(--rsa-link)]">Gerenciar créditos individuais</Link></main>;
}
