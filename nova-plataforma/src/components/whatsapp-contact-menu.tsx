"use client";
import { useState } from "react";
import Link from "next/link";
import { MessageCircle, X, ChevronRight, Headset } from "lucide-react";
import { SUPPORT_DEPARTMENTS,whatsappHref } from "@/lib/support/shared";

export default function WhatsAppContactMenu({number,hours}:{number:string;hours:string}){
  const [open,setOpen]=useState(false);
  return <div className="fixed bottom-5 right-5 z-[100] sm:bottom-7 sm:right-7">
    {open&&<section aria-label="Atendimento Redações S.A." className="absolute bottom-[68px] right-0 w-[min(340px,calc(100vw-40px))] overflow-hidden rounded-2xl border border-[#dce5dc] bg-white text-[#20382d] shadow-2xl">
      <div className="flex items-start justify-between gap-3 bg-[#174638] p-4 text-white"><div><p className="text-base font-bold">Redações S.A.</p><p className="mt-1 text-xs text-[#d6f6e9]">Como podemos ajudar?</p></div><button type="button" aria-label="Fechar atendimento" onClick={()=>setOpen(false)} className="rounded-lg p-1 hover:bg-white/15"><X size={19}/></button></div>
      {hours&&<p className="bg-[#eef4ee] px-4 py-2 text-xs text-[#477763]">{hours}</p>}
      <div className="divide-y divide-[#e7ece6] px-3">{SUPPORT_DEPARTMENTS.map(d=><a key={d.id} href={whatsappHref(number,"Setor: "+d.label+"\n"+d.message)} target="_blank" rel="noreferrer" onClick={()=>setOpen(false)} className="flex items-center gap-3 rounded-lg px-2 py-2.5 hover:bg-[#f5f6f1]"><span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#eef4ee] text-[#477763]"><MessageCircle size={17}/></span><span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{d.label}</span><span className="block text-xs text-[#68756d]">{d.description}</span></span><ChevronRight size={15} className="text-[#477763]"/></a>)}</div>
      <Link href="/atendimento" onClick={()=>setOpen(false)} className="m-3 flex items-center justify-center gap-2 rounded-lg border border-[#dce5dc] px-3 py-2.5 text-xs font-semibold text-[#174638]"><Headset size={16}/> Abrir ou acompanhar chamado na plataforma</Link>
    </section>}
    <button type="button" aria-label={open?"Fechar opções de atendimento":"Fale com a Redações S.A. pelo WhatsApp"} aria-expanded={open} title="Atendimento" onClick={()=>setOpen(v=>!v)} className="flex h-14 w-14 items-center justify-center rounded-full bg-[#25D366] text-white shadow-[0_8px_24px_rgba(0,0,0,.35)] transition-transform hover:scale-105 focus:outline-none focus:ring-4 focus:ring-[#25D366]/40">{open?<X size={26}/>:<MessageCircle size={28}/>}</button>
  </div>
}
