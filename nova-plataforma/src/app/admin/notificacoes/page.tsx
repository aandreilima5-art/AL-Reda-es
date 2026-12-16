import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { updateNotificationPreference } from "./actions";

export default async function NotificationsAdminPage() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (profile?.role !== "admin") redirect("/");
  const [{ data: preferences, error }, { data: history, error: historyError }] = await Promise.all([
    supabase.from("notification_preferences").select("*").order("notification_type"),
    supabase.from("user_notifications").select("id,user_id,title,body,notification_type,email_status,email_error,created_at,read_at").order("created_at",{ascending:false}).limit(100)
  ]);
  return <main className="min-h-screen bg-[#f5f6f1] px-5 py-10 text-[#20382d]">
    <div className="mx-auto max-w-6xl">
      <Link href="/admin" className="text-sm font-semibold text-[#477763]">← Voltar ao painel</Link>
      <div className="mt-5 flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-[.2em] text-[#668173]">Comunicação</p><h1 className="mt-2 text-3xl font-black text-[#174638]">Central de notificações</h1><p className="mt-2 text-sm text-[#68756d]">Controle os canais e acompanhe os registros de entrega.</p></div><span className="rounded-full bg-white px-4 py-2 text-xs font-semibold text-[#477763]">E-mail + plataforma</span></div>
      <section className="mt-8 rounded-2xl border border-[#dce5dc] bg-white p-5 sm:p-7">
        <h2 className="text-xl font-bold text-[#174638]">Preferências de envio</h2>
        <p className="mt-1 text-sm text-[#68756d]">Ative ou desative cada canal por categoria.</p>
        {error ? <p className="mt-4 rounded-xl bg-red-50 p-4 text-sm text-red-700">Aplique a migration de notificações no Supabase para habilitar esta área.</p> : <div className="mt-5 divide-y divide-[#e7ece6]">{(preferences||[]).map((item:any)=><form action={updateNotificationPreference} key={item.notification_type} className="flex flex-col gap-4 py-5 sm:flex-row sm:items-center sm:justify-between"><input type="hidden" name="notification_type" value={item.notification_type}/><div><h3 className="font-semibold text-[#174638]">{item.label}</h3><p className="mt-1 text-sm text-[#68756d]">{item.description}</p></div><div className="flex flex-wrap items-center gap-4 text-sm"><label className="flex items-center gap-2"><input type="checkbox" name="email_enabled" defaultChecked={item.email_enabled} className="h-4 w-4 accent-[#174638]"/> E-mail</label><label className="flex items-center gap-2"><input type="checkbox" name="in_app_enabled" defaultChecked={item.in_app_enabled} className="h-4 w-4 accent-[#174638]"/> Interna</label><button className="rounded-lg bg-[#174638] px-4 py-2 font-semibold text-white">Salvar</button></div></form>)}</div>}
      </section>
      <section className="mt-8 rounded-2xl border border-[#dce5dc] bg-white p-5 sm:p-7"><div className="flex items-center justify-between"><div><h2 className="text-xl font-bold text-[#174638]">Histórico recente</h2><p className="mt-1 text-sm text-[#68756d]">Últimos 100 registros individuais.</p></div><span className="rounded-full bg-[#eef4ee] px-3 py-1 text-xs font-semibold text-[#477763]">{history?.length||0} registros</span></div>
      {historyError ? <p className="mt-4 text-sm text-red-700">Histórico indisponível. Verifique a migration do Supabase.</p> : <div className="mt-5 space-y-3">{(history||[]).length===0?<p className="text-sm text-[#68756d]">Ainda não há notificações registradas.</p>:(history||[]).map((item:any)=><article key={item.id} className="rounded-xl border border-[#e7ece6] p-4"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold text-[#174638]">{item.title}</h3><span className="text-xs text-[#68756d]">{new Date(item.created_at).toLocaleString("pt-BR")}</span></div><p className="mt-1 text-sm text-[#68756d]">{item.body}</p><p className="mt-1 text-xs text-[#87938a]">Destinatário: {item.user_id}</p><div className="mt-3 flex flex-wrap gap-2 text-xs"><span className="rounded-full bg-[#eef4ee] px-2 py-1">E-mail: {item.email_status}</span><span className="rounded-full bg-[#eef4ee] px-2 py-1">{item.read_at?"Lida":"Não lida"}</span>{item.email_error?<span className="text-red-700">{item.email_error}</span>:null}</div></article>)}</div>}</section>
    </div>
  </main>;
}
