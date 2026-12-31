import { getRequestRoleProfile } from "@/lib/workspace-context";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";
import { updateNotificationPreference, testNotificationEmail, processPendingNotifications, sendExistingPublication } from "./actions";
import NotificationHistory from "./notification-history";
import ManualAnnouncement from "./manual-announcement";
import { loadNotificationGroups } from "@/lib/notifications/history";
import { notificationFrom } from "@/lib/notifications/delivery";

export const maxDuration=60;

export default async function NotificationsAdminPage({searchParams}:{searchParams:Promise<{result?:string}>}) {
  const {result}=await searchParams;
  const supabase = await createSupabaseServerClient();
  const user=await getRequestUser();
  if (!user) redirect("/login");
  const profile=await getRequestRoleProfile(user.id);
  if (profile?.role !== "admin") redirect("/");
  const now=new Date().toISOString();
  const [{ data: preferences, error }, { groups, historyError }, {data: currentPosts}] = await Promise.all([
    supabase.from("notification_preferences").select("*").order("notification_type"),
    loadNotificationGroups(supabase).then(groups=>({groups,historyError:false})).catch(error=>{console.error("[notifications] History",error);return {groups:[],historyError:true};}),
    supabase.from("dashboard_content").select("id,title,content_type,notice_dispatched_at").eq("published",true).lte("starts_at",now).or(`ends_at.is.null,ends_at.gt.${now}`).order("starts_at",{ascending:false}).limit(20)
  ]);
  return <main className="min-h-screen bg-[#f5f6f1] px-5 py-10 text-[#20382d]">
    <div className="mx-auto max-w-6xl">
      <Link href="/admin" className="text-sm font-semibold text-[#477763]">← Voltar ao painel</Link>
      <div data-rsa-page-title="group" className="mt-5 flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-[.2em] text-[#668173]">Comunicação</p><h1 className="mt-2 text-3xl font-black text-[#174638]">Central de notificações</h1><p className="mt-2 text-sm text-[#68756d]">Controle os canais e acompanhe os registros de entrega.</p></div><span className="rounded-full bg-white px-4 py-2 text-xs font-semibold text-[#477763]">E-mail + plataforma</span></div>
      {result&&<p role="status" className={`mt-5 rounded-xl p-4 text-sm font-semibold ${["failed","error"].includes(result)?"bg-red-50 text-red-700":"bg-emerald-50 text-emerald-800"}`}>{({accepted:"E-mail de teste aceito pelo Resend. Confira sua caixa de entrada e o spam.",failed:"O teste não foi aceito. Veja o motivo no histórico abaixo.",processed:"Fila processada. Confira os resultados no histórico.",queued:"Processamento solicitado. Atualize o histórico para acompanhar os resultados.",already:"Este aviso não gerou novos registros (já processado ou sem destinatários).",error:"Não foi possível concluir a operação. Confira a migration e a configuração."} as Record<string,string>)[result]||"Operação concluída."}</p>}
      <ManualAnnouncement enabled={Boolean(process.env.RESEND_API_KEY&&preferences?.some(item=>item.notification_type==="admin_announcement"&&item.email_enabled))}/>
      <section className="mt-6 rounded-2xl border border-[#dce5dc] bg-white p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div><h2 className="text-xl font-bold text-[#174638]">Diagnóstico de e-mail</h2><p className="mt-1 text-sm text-[#68756d]">Teste o envio antes de comunicar os alunos.</p></div>
          <form action={testNotificationEmail}><button className="rounded-lg bg-[#174638] px-4 py-2 text-sm font-semibold text-white">Enviar teste para mim</button></form>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">{[
          ["Chave Resend",process.env.RESEND_API_KEY?"Cadastrada":"Ausente"],
          ["Rotina diária",process.env.CRON_SECRET?"Chave de agendamento cadastrada":"Chave ausente"],
          ["Asaas",process.env.ASAAS_API_KEY?"Chave cadastrada":"Chave ausente"]
        ].map(([name,value])=><div key={name} className="rounded-xl bg-[#f5f6f1] p-3"><p className="text-xs text-[#68756d]">{name}</p><p className="mt-1 text-sm font-semibold">{value}</p></div>)}</div>
        <p className="mt-4 break-all text-sm"><strong>Remetente:</strong> {notificationFrom()}</p>
        <p className="mt-2 text-sm text-[#68756d]">O domínio do remetente precisa estar verificado no <a className="font-semibold underline" href="https://resend.com/domains" target="_blank" rel="noreferrer">Resend</a>. Chave cadastrada não comprova que a entrega funciona. Os lembretes automáticos são programados diariamente para 8h (horário de Recife).</p>
        <p className="mt-1 text-xs text-[#68756d]">Cobranças: até 3 dias antes e no vencimento, somente quando pendentes no Asaas. Cada aluno recebe seu e-mail individualmente.</p>
      </section>
      {(currentPosts||[]).length>0&&<section className="mt-6 rounded-2xl border border-[#dce5dc] bg-white p-5 sm:p-7"><h2 className="text-lg font-bold text-[#174638]">Publicações vigentes</h2><p className="mt-1 text-sm text-[#68756d]">Novas publicações disparam automaticamente. Para as antigas, envie o aviso manualmente apenas uma vez aos alunos elegíveis.</p><div className="mt-3 divide-y divide-[#e7ece6]">{currentPosts?.map(post=><div key={post.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p className="text-xs text-[#68756d]">{post.content_type==="weekly_topic"?"Tema semanal":"Comunicado"}</p><p className="text-sm font-semibold">{post.title}</p></div>{post.notice_dispatched_at?<span className="text-xs text-[#477763]">Registrado na fila</span>:<form action={sendExistingPublication}><input type="hidden" name="post_id" value={post.id}/><button className="rounded-lg border border-[#477763] px-3 py-2 text-xs font-semibold text-[#174638]">Enviar aviso aos alunos</button></form>}</div>)}</div></section>}
      <section className="mt-8 rounded-2xl border border-[#dce5dc] bg-white p-5 sm:p-7">
        <h2 className="text-xl font-bold text-[#174638]">Preferências de envio</h2>
        <p className="mt-1 text-sm text-[#68756d]">Ative ou desative cada canal por categoria.</p>
        {error ? <p className="mt-4 rounded-xl bg-red-50 p-4 text-sm text-red-700">Aplique a migration de notificações no Supabase para habilitar esta área.</p> : <div className="mt-5 divide-y divide-[#e7ece6]">{(preferences||[]).map((item:any)=><form action={updateNotificationPreference} key={item.notification_type} className="flex flex-col gap-4 py-5 sm:flex-row sm:items-center sm:justify-between"><input type="hidden" name="notification_type" value={item.notification_type}/><div><h3 className="font-semibold text-[#174638]">{item.label}</h3><p className="mt-1 text-sm text-[#68756d]">{item.description}</p></div><div className="flex flex-wrap items-center gap-4 text-sm"><label className="flex items-center gap-2"><input type="checkbox" name="email_enabled" defaultChecked={item.email_enabled} className="h-4 w-4 accent-[#174638]"/> E-mail</label><label className="flex items-center gap-2"><input type="checkbox" name="in_app_enabled" defaultChecked={item.in_app_enabled} className="h-4 w-4 accent-[#174638]"/> Interna</label><button className="rounded-lg bg-[#174638] px-4 py-2 font-semibold text-white">Salvar</button></div></form>)}</div>}
      </section>
      <section className="mt-8 rounded-2xl border border-[#dce5dc] bg-white p-5 sm:p-7"><div className="flex items-center justify-between"><div><h2 className="text-xl font-bold text-[#174638]">Histórico recente</h2><p className="mt-1 text-sm text-[#68756d]">Até 25 disparos recentes. Expanda para consultar os destinatários.</p></div><form action={processPendingNotifications}><button className="rounded-lg border border-[#477763] px-3 py-2 text-xs font-semibold text-[#174638]">Processar fila pendente</button></form></div>
      {historyError ? <p className="mt-4 text-sm text-red-700">Histórico indisponível. Verifique a migration do Supabase.</p> : <div className="mt-5"><NotificationHistory groups={groups} now={now}/></div>}</section>
    </div>
  </main>;
}
