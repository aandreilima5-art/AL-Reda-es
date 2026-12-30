"use client";
import {useEffect,useRef,useState} from "react";
import Link from "next/link";
import {usePathname} from "next/navigation";
import {MessageCircle,Phone, X, ChevronRight, Headset,ExternalLink} from "lucide-react";
import {SUPPORT_DEPARTMENTS,whatsappHref,normalizeBrazilianPhone,SUPPORT_DEFAULT_NUMBER} from "@/lib/support/shared";

export default function WhatsAppContactMenu({number,hours}:{number:string;hours:string}){
 const pathname=usePathname();
 const [open,setOpen]=useState(false),container=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null);
 const official=normalizeBrazilianPhone(number)||SUPPORT_DEFAULT_NUMBER;
 useEffect(()=>{
  if(!open)return;
  const onPointer=(e:PointerEvent)=>{if(e.target instanceof Node&&!container.current?.contains(e.target))setOpen(false);};
  const onKey=(e:KeyboardEvent)=>{if(e.key==="Escape"){setOpen(false);trigger.current?.focus();}};
  document.addEventListener("pointerdown",onPointer);document.addEventListener("keydown",onKey);
  return()=>{document.removeEventListener("pointerdown",onPointer);document.removeEventListener("keydown",onKey);};
 },[open]);
 if(pathname.startsWith("/parceria/acesso/"))return null;
 return <div ref={container} className="rsa-wa-float">
  {open&&<section aria-label="Atendimento Redações S.A." id="rsa-wa-menu" className="rsa-wa-menu">
   <div className="rsa-wa-header"><div className="rsa-wa-header-icon"><MessageCircle size={21}/></div><div className="min-w-0 flex-1"><strong>Redações S.A.</strong><span>Atendimento oficial</span></div><button type="button" aria-label="Fechar atendimento" className="rsa-wa-close" onClick={()=>{setOpen(false);trigger.current?.focus();}}><X size={19}/></button></div>
   <div className="rsa-wa-body">
    {hours&&<p className="rsa-wa-hours">{hours}</p>}
    <a href={whatsappHref(official,"Olá! Gostaria de falar com a Redações S.A.")} target="_blank" rel="noopener noreferrer" onClick={()=>setOpen(false)} className="rsa-wa-direct"><Phone size={17}/> Abrir WhatsApp <ExternalLink size={15}/></a>
    <p className="rsa-wa-label">Ou escolha um setor</p>
    <div className="rsa-wa-departments">{SUPPORT_DEPARTMENTS.map(d=><a key={d.id} href={whatsappHref(official,"Setor: "+d.label+"\n"+d.message)} target="_blank" rel="noopener noreferrer" onClick={()=>setOpen(false)} className="rsa-wa-department"><span className="rsa-wa-icon"><MessageCircle size={16}/></span><span className="min-w-0 flex-1"><strong>{d.label}</strong><small>{d.description}</small></span><ChevronRight size={16}/></a>)}</div>
    <Link href="/atendimento" onClick={()=>setOpen(false)} className="rsa-wa-support"><Headset size={16}/> Abrir ou acompanhar chamado</Link>
   </div>
  </section>}
  <button ref={trigger} type="button" aria-label={open?"Fechar opções de atendimento":"Fale com a Redações S.A. pelo WhatsApp"} aria-expanded={open} aria-controls="rsa-wa-menu" title="WhatsApp" onClick={()=>setOpen(v=>!v)} className="rsa-wa-button">{open?<X size={26}/>:<span className="rsa-wa-symbol" aria-hidden><MessageCircle size={31} strokeWidth={2}/><Phone size={15} strokeWidth={2.25}/></span>}</button>
 </div>
}
