import { getRequestRoleProfile } from "@/lib/workspace-context";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";
import { markNotificationRead, markAllNotificationsRead } from "./actions";

export default async function NotificationsPage() {
 const supabase=await createSupabaseServerClient();
 const user=await getRequestUser();
 if(!user) redirect("/login");
 const profile=await getRequestRoleProfile(user.id);
 const back=profile?.role==="student"?"/student":profile?.role==="admin"?"/admin":"/profissional";
 const {data:items,error}=await supabase.from("user_notifications").select("id,title,body,href,created_at,read_at").eq("user_id",user.id).eq("in_app_visible",true).order("created_at",{ascending:false}).limit(100);
 const unread=(items||[]).filter(x=>!x.read_at).length;
 return <main className="min-h-screen bg-[#f5f6f1] px-5 py-10 text-[#20382d]"><div className="mx-auto max-w-3xl"><Link href={back} className="text-sm font-semibold text-[#477763]">← Voltar ao painel</Link><div data-rsa-page-title="group" className="mt-5 flex items-center justify-between gap-3"><div><h1 className="text-3xl font-black text-[#174638]">Notificações</h1><p className="mt-2 text-sm text-[#68756d]">{unread} não lida(s)</p></div>{unread>0?<form action={markAllNotificationsRead}><button className="rounded-xl border border-[#cbd8cd] bg-white px-4 py-2 text-sm font-semibold text-[#174638]">Marcar todas como lidas</button></form>:null}</div>{error?<p className="mt-6 rounded-xl bg-red-50 p-4 text-sm text-red-700">Não foi possível carregar as notificações. Tente novamente mais tarde.</p>:<div className="mt-7 space-y-3">{(items||[]).length===0?<div className="rounded-2xl border border-dashed border-[#cbd8cd] bg-white p-10 text-center"><h2 className="font-semibold text-[#174638]">Tudo em dia!</h2><p className="mt-2 text-sm text-[#68756d]">Quando houver novidades, elas aparecerão aqui.</p></div>:(items||[]).map(item=><article key={item.id} className={item.read_at?"rounded-2xl border border-[#e1e7df] bg-white p-5":"rounded-2xl border border-[#b7cbbb] bg-[#eef4ee] p-5"}><div className="flex items-start justify-between gap-3"><div><div className="flex items-center gap-2"><h2 className="font-bold text-[#174638]">{item.title}</h2>{!item.read_at?<span className="h-2 w-2 rounded-full bg-[#20a477]"/>:null}</div><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[#53645a]">{item.body}</p><p className="mt-3 text-xs text-[#7b887f]">{new Date(item.created_at).toLocaleString("pt-BR",{timeZone:"America/Recife"})}</p>{item.href?<Link href={item.href} className="mt-3 inline-block text-sm font-semibold text-[#477763]">Acessar conteúdo →</Link>:null}</div>{!item.read_at?<form action={markNotificationRead}><input type="hidden" name="id" value={item.id}/><button className="shrink-0 text-xs font-semibold text-[#477763]">Marcar como lida</button></form>:null}</div></article>)}</div>}</div></main>;
}
