"use client";

import { useRef, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, Mail, Users } from "lucide-react";
import type { NotificationGroup, RecipientPage } from "@/lib/notifications/history";
import { loadNotificationRecipients, retryNotification, processAnnouncementPending } from "./actions";

const PAGE_SIZE=20;
const formatDate=(value:string)=>new Date(value).toLocaleString("pt-BR",{timeZone:"America/Recife",day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit"});
const labels:Record<string,string>={sent:"Aceito pelo Resend",pending:"Na fila",failed:"Falhou",disabled:"Não enviado",not_requested:"Não solicitado"};
const statusColor:Record<string,string>={sent:"bg-emerald-50 text-emerald-800",pending:"bg-amber-50 text-amber-800",failed:"bg-red-50 text-red-700",disabled:"bg-slate-100 text-slate-600",not_requested:"bg-slate-100 text-slate-600"};

function DispatchRow({group,now}:{group:NotificationGroup;now:string}) {
  const [data,setData]=useState<RecipientPage|null>(null);
  const [page,setPage]=useState(0);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState(false);
  const request=useRef(false);
  async function load(next:number) {
    if(request.current)return;
    request.current=true;setLoading(true);setError(false);
    try{const result=await loadNotificationRecipients(group.id,next);setData(result);setPage(next);}
    catch{setError(true);}
    finally{setLoading(false);request.current=false;}
  }

  return <details className="group rounded-xl border border-[#dce5dc] bg-white open:border-[#a9c4b4]"
    onToggle={e=>{if(e.currentTarget.open&&!data&&!error)void load(0);}}>
    <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3.5 focus-visible:outline focus-visible:outline-[#477763] [&::-webkit-details-marker]:hidden">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#eef4ee] text-[#477763]"><Mail size={18}/></span>
      <div className="min-w-0 flex-1">
        <h3 className="break-words text-sm font-semibold text-[#174638]">{group.title}</h3>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#68756d]">
          <span>{formatDate(group.createdAt)}</span>
          <span className="inline-flex items-center gap-1"><Users size={13}/>{group.total} {group.total===1?"destinatário":"destinatários"}</span>
        </div>
      </div>
      <div className="hidden flex-wrap justify-end gap-1.5 sm:flex">
        {group.sent>0&&<span className="rounded-full bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-800">{group.sent} aceito(s)</span>}
        {group.pending>0&&<span className="rounded-full bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800">{group.pending} na fila</span>}
        {group.failed>0&&<span className="rounded-full bg-red-50 px-2 py-1 text-xs font-medium text-red-700">{group.failed} falha(s)</span>}
        {group.other>0&&<span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-medium text-slate-600">{group.other} não enviado(s)</span>}
      </div>
      <ChevronDown size={17} className="shrink-0 text-[#477763] transition-transform group-open:rotate-180"/>
    </summary>
    <div className="border-t border-[#e7ece6] px-4 pb-4 pt-3">
      <p className="whitespace-pre-wrap break-words text-sm text-[#53675a]">{group.body}</p>
      {group.manual&&group.pending>0&&<form action={processAnnouncementPending} className="mt-3"><input type="hidden" name="anchor_id" value={group.id}/><button className="rounded-lg border border-[#477763] px-3 py-2 text-xs font-semibold text-[#174638]">Processar pendentes deste aviso</button></form>}
      <div className="mt-4 flex flex-wrap gap-x-3 gap-y-1 text-xs text-[#68756d] sm:hidden">
        <span>{group.sent} aceito(s)</span><span>{group.pending} na fila</span><span>{group.failed} falha(s)</span><span>{group.other} não enviado(s)</span>
      </div>
      <div className="mt-4 flex items-center justify-between gap-2">
        <h4 className="text-sm font-semibold text-[#174638]">Destinatários</h4>
        <span className="text-xs text-[#68756d]">{data?data.total:group.total} registro(s)</span>
      </div>
      {loading&&<p role="status" className="py-4 text-sm text-[#68756d]">Carregando destinatários…</p>}
      {error&&<div role="alert" className="mt-3 flex flex-wrap items-center gap-3 text-sm text-red-700">Não foi possível carregar os destinatários.<button type="button" onClick={()=>void load(page)} className="font-semibold underline">Tentar novamente</button></div>}
      {data&&!loading&&<div className="mt-2 divide-y divide-[#e7ece6]">
        {data.rows.length===0&&<p className="py-3 text-sm text-[#68756d]">Nenhum destinatário disponível.</p>}
        {data.rows.map(item=><div key={item.id} className="py-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="break-words text-sm font-semibold text-[#20382d]">{item.name||item.email||"Destinatário"}</p>
              {item.email&&item.name?<p className="mt-0.5 break-all text-xs text-[#68756d]">{item.email}</p>:null}
              {!item.email&&!item.name?<p className="break-all text-xs text-[#68756d]">{item.user_id}</p>:null}
            </div>
            <span className={"rounded-full px-2 py-1 text-xs font-semibold "+(statusColor[item.email_status]||"bg-slate-100 text-slate-600")}>{labels[item.email_status]||item.email_status}</span>
          </div>
          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-[#68756d]">
            {item.email_sent_at&&<span>{formatDate(item.email_sent_at)}</span>}
            <span>{item.in_app_visible===false?"Somente e-mail":item.read_at?"Notificação interna lida":"Notificação interna não lida"}</span>
            {item.email_attempt_count>0&&<span>{item.email_attempt_count} tentativa(s)</span>}
            {item.email_provider_id&&<span className="break-all">ID Resend: {item.email_provider_id}</span>}
          </div>
          {item.email_error&&<p className="mt-2 break-words text-xs text-red-700">{item.email_error}</p>}
          {item.email_retryable&&item.email_status==="failed"&&(!item.email_expires_at||item.email_expires_at>now)&&<form action={retryNotification} className="mt-2"><input name="id" type="hidden" value={item.id}/><button className="text-xs font-semibold underline text-[#174638]">Tentar envio novamente</button></form>}
        </div>)}
      </div>}
      {data&&data.total>PAGE_SIZE&&<div className="mt-3 flex items-center justify-between border-t border-[#e7ece6] pt-3 text-xs">
        <button type="button" disabled={loading||page===0} onClick={()=>void load(page-1)} className="inline-flex items-center gap-1 text-[#477763] disabled:opacity-40"><ChevronLeft size={15}/>Anterior</button>
        <span className="text-[#68756d]">{page*PAGE_SIZE+1}–{Math.min((page+1)*PAGE_SIZE,data.total)} de {data.total}</span>
        <button type="button" disabled={loading||(page+1)*PAGE_SIZE>=data.total} onClick={()=>void load(page+1)} className="inline-flex items-center gap-1 text-[#477763] disabled:opacity-40">Próximo<ChevronRight size={15}/></button>
      </div>}
      {data&&<p className="mt-3 text-[11px] text-[#68756d]">O endereço exibido é o e-mail atualmente cadastrado pelo destinatário.</p>}
    </div>
  </details>;
}

export default function NotificationHistory({groups,now}:{groups:NotificationGroup[];now:string}) {
  if(!groups.length)return <p className="text-sm text-[#68756d]">Ainda não há notificações registradas.</p>;
  return <div className="space-y-2">{groups.map(group=><DispatchRow key={group.id+":"+group.total+":"+group.sent+":"+group.failed+":"+group.pending+":"+group.other} group={group} now={now}/>)}</div>;
}
