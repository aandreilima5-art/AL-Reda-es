"use client";

import { useEffect,useState } from "react";
import { useFormStatus } from "react-dom";
import { useRouter } from "next/navigation";
import { RefreshCw,Send,Paperclip,MessageSquareText } from "lucide-react";
import { sendSupportWhatsApp } from "./actions";

const input="w-full rounded-xl border border-[var(--rsa-line)] bg-[var(--rsa-bg)] px-3 py-2.5 text-sm";
const button="inline-flex items-center justify-center gap-2 rounded-xl bg-[#174638] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50";
function SendButton({mode}:{mode:string}){
  const {pending}=useFormStatus();
  return <button type="submit" data-wa-sending={pending?"true":undefined} disabled={pending} className={button}><Send size={16}/>{pending?"Enviando…":mode==="template"?"Enviar modelo":"Enviar pelo WhatsApp"}</button>;
}

export function SupportRefresh({enabled}:{enabled:boolean}){
  const router=useRouter();const [refreshing,setRefreshing]=useState(false);
  useEffect(()=>{
    if(!enabled)return;
    const interval=window.setInterval(()=>{
      if(document.visibilityState!=="visible"||document.querySelector('[data-wa-sending="true"]'))return;
      const active=document.activeElement;
      if(active?.matches("input,textarea,select,[contenteditable=true]"))return;
      router.refresh();
    },15000);
    return ()=>window.clearInterval(interval);
  },[enabled,router]);
  return <button type="button" disabled={refreshing} onClick={()=>{setRefreshing(true);router.refresh();window.setTimeout(()=>setRefreshing(false),1200);}} className="inline-flex items-center gap-2 rounded-xl border border-[var(--rsa-line)] px-3 py-2 text-xs font-semibold"><RefreshCw size={15} className={refreshing?"animate-spin":""}/> Atualizar fila</button>;
}

export default function WhatsAppComposer({base,ticketId,requestId,ready,windowOpen,templateName,phoneMatches,lastInbound}:{base:string;ticketId:string;requestId:string;ready:boolean;windowOpen:boolean;templateName:string;phoneMatches:boolean;lastInbound:string|null}){
  const [choice,setChoice]=useState<"text"|"media"|"template">("text");
  const mode=windowOpen?choice:"template";
  if(!ready)return <div className="mt-4 rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-sm">A API do WhatsApp ainda não está configurada. Use o registro manual abaixo enquanto a administração conecta a Meta.</div>;
  if(!phoneMatches)return <div className="mt-4 rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-sm">Esta conversa pertence a outro número conectado. O envio foi bloqueado para evitar encaminhar pelo número incorreto.</div>;
  if(!windowOpen&&!templateName)return <div className="mt-4 rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-sm"><strong>{lastInbound?"Janela de 24 horas encerrada.":"Aguardando mensagem do contato."}</strong><div className="mt-1">A Meta exige um modelo aprovado para iniciar ou retomar uma conversa. Aguarde uma mensagem do contato ou configure o modelo nas variáveis da integração.</div></div>;
  return <section className="mt-5 rounded-xl border border-[var(--rsa-line)] bg-[var(--rsa-surface)] p-3 sm:p-4">
    <h3 className="flex items-center gap-2 text-sm font-semibold"><MessageSquareText size={17}/> Responder pelo WhatsApp</h3>
    <div className="mt-1 text-xs text-[var(--rsa-muted)]">{windowOpen?"Janela de atendimento aberta. A Meta recebe a mensagem imediatamente.":"Use um modelo previamente aprovado na Meta. Não é permitido enviar texto livre fora da janela."}</div>
    <form action={sendSupportWhatsApp} className="mt-3 space-y-3">
      <input type="hidden" name="return_to" value={base}/><input type="hidden" name="ticket" value={ticketId}/><input type="hidden" name="request_id" value={requestId}/>
      <label className="block text-xs font-semibold">Tipo de mensagem<select name="mode" className={input+" mt-1"} value={mode} onChange={e=>setChoice(e.target.value as typeof choice)}>
        {windowOpen&&<><option value="text">Mensagem de texto</option><option value="media">Imagem ou PDF</option></>}{templateName&&<option value="template">Modelo aprovado</option>}
      </select></label>
      {mode==="template"?<div className="space-y-2"><div className="rounded-lg border border-[var(--rsa-line)] p-3 text-sm">Modelo: <strong>{templateName}</strong></div><label className="flex items-start gap-2 text-xs"><input type="checkbox" name="opt_in" value="yes" required className="mt-0.5"/>Confirmo que o contato autorizou receber mensagens e que este modelo é apropriado para a solicitação.</label></div>:
        <>{mode==="media"&&<label className="block text-xs font-semibold"><span className="flex items-center gap-1"><Paperclip size={15}/> Imagem JPG/PNG ou PDF, até 3 MB</span><input type="file" name="attachment" accept="image/jpeg,image/png,application/pdf" className={input+" mt-1"} required/></label>}<textarea name="body" aria-label={mode==="media"?"Legenda":"Mensagem para WhatsApp"} maxLength={mode==="media"?1024:4096} required={mode==="text"} rows={3} className={input} placeholder={mode==="media"?"Legenda opcional":"Escreva a resposta ao contato..."}/></>}
      <SendButton mode={mode}/>
    </form>
  </section>;
}
