import Link from "next/link";
import {redirect} from "next/navigation";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";
import {sendConversationMessage} from "./actions";

type Conversation={id:string;service:string;counterpart_name:string;updated_at:string;last_message:string|null;can_send:boolean};
const labels:Record<string,string>={essay_monitoring:"Monitoria de redação",essay_correction:"Correção de redação",mentorship:"Mentoria",simulado:"Simulados",lesson:"Aula particular",interactive:"Monitoria interativa e dúvidas"};
const date=(d:string)=>new Date(d).toLocaleString("pt-BR",{timeZone:"America/Recife",dateStyle:"short",timeStyle:"short"});

export default async function MessagesPage({searchParams}:{searchParams:Promise<{thread?:string;error?:string}>}){
 const params=await searchParams;
 const s=await createSupabaseServerClient();const user=await getRequestUser();if(!user)redirect("/login?next="+encodeURIComponent("/mensagens"+(params.thread?"?thread="+encodeURIComponent(params.thread):"")));
 const {data,error}=await s.rpc("list_professional_conversations");
 const conversations=(data||[]) as Conversation[];
 const active=params.thread?conversations.find(c=>c.id===params.thread):conversations[0];
 const {data:rows,error:messageError}=active?await s.from("professional_conversation_messages").select("id,sender_id,body,created_at").eq("conversation_id",active.id).order("created_at",{ascending:false}).order("id",{ascending:false}).limit(200):{data:[],error:null};
 const messages=(rows||[]).slice().reverse();
 return <main className="min-h-screen bg-[var(--rsa-bg)] text-[var(--rsa-text)]"><div className="mx-auto max-w-7xl space-y-5 px-4 py-8 sm:px-6">
 <header data-rsa-page-title="group" className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-3xl font-bold">Mensagens</h1><p className="mt-1 text-sm text-[var(--rsa-muted)]">Converse com os alunos ou profissionais vinculados aos seus atendimentos.</p></div><Link href="/notificacoes" className="rounded-xl border border-[var(--rsa-line)] px-4 py-2 text-sm font-semibold">Ver notificações</Link></header>
 {error?<p role="alert" className="rounded-xl bg-red-500/10 p-4 text-sm text-red-600">Não foi possível carregar as conversas.</p>:<div className="grid gap-4 lg:grid-cols-[minmax(240px,320px)_1fr]">
 <aside className="rounded-2xl border border-[var(--rsa-line)] bg-[var(--rsa-surface)] p-3"><h2 className="px-2 py-2 font-semibold">Conversas</h2>{conversations.length===0?<p className="px-2 py-5 text-sm text-[var(--rsa-muted)]">As conversas aparecem quando você tem um atendimento ou correção vinculada a outra pessoa.</p>:<div className="max-h-[70vh] overflow-y-auto space-y-1">{conversations.map(c=><Link key={c.id} href={"/mensagens?thread="+c.id} aria-current={c.id===active?.id?"page":undefined} className={"block rounded-xl p-3 "+(c.id===active?.id?"bg-[var(--rsa-accent-soft)]":"hover:bg-[var(--rsa-bg)]")}><p className="truncate text-sm font-semibold">{c.counterpart_name}</p><p className="mt-1 text-xs text-[var(--rsa-muted)]">{labels[c.service]||c.service}</p><p className="mt-1 truncate text-xs opacity-75">{c.last_message||"Sem mensagens"}</p></Link>)}</div>}</aside>
 <section className="min-h-[460px] rounded-2xl border border-[var(--rsa-line)] bg-[var(--rsa-surface)] p-4 sm:p-6">
 {active?<><header className="border-b border-[var(--rsa-line)] pb-4"><h2 className="text-xl font-semibold">{active.counterpart_name}</h2><p className="mt-1 text-sm text-[var(--rsa-muted)]">{labels[active.service]||active.service}</p></header>
 {messageError?<p className="mt-4 text-sm text-red-600">Não foi possível carregar as mensagens.</p>:<div className="my-4 min-h-48 max-h-[56vh] overflow-y-auto space-y-3" aria-label="Histórico de mensagens">{messages.length===0?<p className="py-10 text-center text-sm text-[var(--rsa-muted)]">Envie a primeira mensagem sobre este atendimento.</p>:messages.map(m=><div key={m.id} className={"flex "+(m.sender_id===user.id?"justify-end":"justify-start")}><article className={"max-w-[90%] rounded-2xl px-4 py-3 sm:max-w-[75%] "+(m.sender_id===user.id?"bg-[#174638] text-white":"border border-[var(--rsa-line)] bg-[var(--rsa-bg)]")}><p className="whitespace-pre-wrap break-words text-sm leading-6">{m.body}</p><p className="mt-1 text-xs opacity-70">{date(m.created_at)}</p></article></div>)}<span id="latest"/></div>}
 {params.error&&<p role="alert" className="mb-3 rounded-lg bg-red-500/10 p-3 text-sm text-red-600">Não foi possível enviar a mensagem. Confira o texto e se a conversa continua disponível.</p>}
 {active.can_send?<form action={sendConversationMessage} className="space-y-2 border-t border-[var(--rsa-line)] pt-4"><input type="hidden" name="conversation_id" value={active.id}/><label className="block text-sm font-medium">Mensagem<textarea name="message" required maxLength={2000} rows={3} placeholder="Escreva sua mensagem..." className="mt-1 w-full rounded-xl border border-[var(--rsa-line)] bg-[var(--rsa-bg)] p-3 text-sm"/></label><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-[var(--rsa-muted)]">O destinatário receberá um aviso por e-mail e responderá aqui.</p><button className="rounded-xl bg-[#174638] px-5 py-2.5 text-sm font-semibold text-white">Enviar mensagem</button></div></form>:<p className="text-sm text-[var(--rsa-muted)]">O profissional não está habilitado para responder no momento.</p>}</>:<p className="py-12 text-center text-sm text-[var(--rsa-muted)]">{params.thread?"Conversa indisponível ou sem acesso.":"Selecione uma conversa para começar."}</p>}
 </section></div>}
 </div></main>;
}
