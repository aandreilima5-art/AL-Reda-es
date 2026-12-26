"use client";
import {useActionState,useState} from "react";
import {bookMonitoringSlot,updateMonitoringPdf} from "./actions";

const input="mt-1.5 block w-full rounded-xl border border-[#dce4dc] bg-white px-3 py-2.5 text-sm text-[#20382d]";
const button="rounded-xl bg-[#174638] px-4 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50";
type Slot={id:string;label:string};
type Model={id:string;title:string;max_score:number|string};

export default function MonitoringBookingForm({slots,models,canBook,modelsError}:{slots:Slot[];models:Model[];canBook:boolean;modelsError?:boolean}){
 const [kind,setKind]=useState("correction");
 const [state,action,pending]=useActionState(bookMonitoringSlot,{});
 return <form action={action} className="mt-4 space-y-4 rounded-2xl border border-[#dce5dc] bg-white p-5 sm:p-6">
  <label className="block text-sm font-semibold">Horário e monitor *<select name="slot_id" required defaultValue="" className={input}><option value="" disabled>Escolha um horário disponível</option>{slots.map(s=><option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
  <fieldset className="space-y-2"><legend className="text-sm font-semibold">Tipo de atendimento *</legend><div className="grid gap-2 sm:grid-cols-2">
   {[["conversation","Orientação e conversa","Tirar dúvidas, revisar estratégias ou conversar sobre a escrita."],["correction","Correção de redação","Receber uma correção e orientações específicas."]].map(([value,title,desc])=><label key={value} className={"flex cursor-pointer items-start gap-3 rounded-xl border p-3 "+(kind===value?"border-[#477763] bg-[#f0f6f1]":"border-[#dce4dc]")}><input className="mt-1 accent-[#174638]" type="radio" name="kind" value={value} checked={kind===value} onChange={()=>setKind(value)}/><span><span className="block text-sm font-semibold">{title}</span><span className="block mt-1 text-xs text-[#68756d]">{desc}</span></span></label>)}
  </div></fieldset>
  <label className="block text-sm font-semibold">Tema ou assunto da monitoria *<input name="topic" required maxLength={300} className={input} placeholder="Ex.: desafios da inclusão digital no Brasil"/></label>
  {kind==="correction"&&<label className="block text-sm font-semibold">Modelo de correção (opcional)<select name="preferred_rubric_id" defaultValue="" className={input}><option value="">Não sei informar</option>{models.map(m=><option key={m.id} value={m.id}>{m.title} · até {Number(m.max_score).toLocaleString("pt-BR")} pontos</option>)}</select>{modelsError&&<span className="mt-1 block text-xs text-[#68756d]">Não foi possível carregar os modelos; você pode agendar sem escolher um.</span>}</label>}
  <label className="block text-sm font-semibold">O que deseja trabalhar? (opcional)<textarea name="goal" maxLength={2000} rows={3} className={input} placeholder="Informe dúvidas, dificuldades ou quais pontos quer revisar."/></label>
  <label className="block text-sm font-semibold">Anexar redação em PDF (opcional)<input name="essay_pdf" type="file" accept="application/pdf,.pdf" className={input}/><span className="mt-1 block text-xs font-normal text-[#68756d]">Até 4 MB. Se preferir, envie ou substitua depois, antes do início do atendimento.</span></label>
  {state.error&&<p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{state.error}</p>}
  <div className="rounded-xl border border-[#dce4dc] p-3 text-sm"><strong>Créditos utilizados nesta reserva</strong><p className="mt-1">1 correção de redação + 1 monitoria de redação</p><p className="text-xs mt-1">O débito ocorre ao confirmar o horário, mesmo sem anexar uma redação.</p></div>
  <button disabled={!canBook||pending||!slots.length} className={button}>{pending?"Reservando…":"Reservar monitoria"}</button>
 </form>;
}

export function MonitoringPdfForm({slotId,hasPdf}:{slotId:string;hasPdf:boolean}){
 const [state,action,pending]=useActionState(updateMonitoringPdf,{});
 return <form action={action} className="mt-3 space-y-2 rounded-xl border border-[#dce4dc] bg-[#f7f9f6] p-3">
  <input type="hidden" name="slot_id" value={slotId}/>
  <label className="block text-xs font-semibold">{hasPdf||state.success?"Substituir PDF anexado":"Adicionar PDF da redação"}<input name="essay_pdf" type="file" accept="application/pdf,.pdf" required className={input}/></label>
  <div className="flex flex-wrap items-center gap-2"><button disabled={pending} className={button}>{pending?"Enviando…":"Salvar PDF"}</button><span className="text-xs text-[#68756d]">Até 4 MB; disponível até o início da monitoria.</span></div>
  {state.error&&<p role="alert" className="text-sm text-red-700">{state.error}</p>}
  {state.success&&<p role="status" className="text-sm text-emerald-700">PDF atualizado com sucesso.</p>}
 </form>;
}

