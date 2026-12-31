"use client";
import {createContext,useContext,useEffect,useState,type ReactNode} from "react";
import {Download,Share2,Smartphone,X} from "lucide-react";

interface InstallEvent extends Event{
 prompt():Promise<void>;
 userChoice:Promise<{outcome:"accepted"|"dismissed";platform:string}>;
}
type PwaState={ready:boolean;installed:boolean;supported:boolean;device:"ios"|"android"|"desktop";prompt:InstallEvent|null;clearPrompt:()=>void};
const PwaContext=createContext<PwaState>({ready:false,installed:false,supported:false,device:"desktop",prompt:null,clearPrompt:()=>{}});
export function PwaProvider({children}:{children:ReactNode}){
 const [ready,setReady]=useState(false),[installed,setInstalled]=useState(false),[supported,setSupported]=useState(false),[device,setDevice]=useState<PwaState["device"]>("desktop"),[prompt,setPrompt]=useState<InstallEvent|null>(null);
 useEffect(()=>{
  const standalone=window.matchMedia("(display-mode: standalone)");
  const ios=/iPad|iPhone|iPod/i.test(navigator.userAgent)||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1);
  const android=/Android/i.test(navigator.userAgent);
  const update=()=>setInstalled(standalone.matches||(navigator as Navigator&{standalone?:boolean}).standalone===true);
  const capture=(event:Event)=>{event.preventDefault();setPrompt(event as InstallEvent);setSupported(true);};
  const done=()=>{setPrompt(null);setInstalled(true);};
  window.addEventListener("beforeinstallprompt",capture);
  window.addEventListener("appinstalled",done);
  standalone.addEventListener("change",update);
  update();setDevice(ios?"ios":android?"android":"desktop");
  setSupported(ios||android||/Chrome|Chromium|Edg\//i.test(navigator.userAgent));setReady(true);
  // The worker is network-first and does not cache authenticated content.
  if("serviceWorker" in navigator&&window.isSecureContext){
   navigator.serviceWorker.register("/sw.js",{scope:"/",updateViaCache:"none"}).catch(()=>{});
  }
  return ()=>{window.removeEventListener("beforeinstallprompt",capture);window.removeEventListener("appinstalled",done);standalone.removeEventListener("change",update);};
 },[]);
 return <PwaContext.Provider value={{ready,installed,supported,device,prompt,clearPrompt:()=>setPrompt(null)}}>{children}</PwaContext.Provider>;
}
export default function InstallApp({variant="card"}:{variant?:"card"|"home"}){
 const {ready,installed,supported,device,prompt,clearPrompt}=useContext(PwaContext);
 const [show,setShow]=useState(false),[busy,setBusy]=useState(false);
 if(!ready||installed||!supported)return null;
 async function install(){
  if(busy)return;
  if(!prompt){setShow(v=>!v);return;}
  setBusy(true);
  try{
   await prompt.prompt();
   const choice=await prompt.userChoice;
   setShow(choice.outcome!=="accepted");
  }catch{setShow(true);}
  finally{clearPrompt();setBusy(false);}
 }
 const ios=device==="ios",android=device==="android";
 const instructions=ios?[
  "Abra redacaosa.com.br no Safari, não no navegador interno de outro aplicativo.",
  "Toque em Compartilhar (quadrado com seta para cima).",
  "Escolha Adicionar à Tela de Início e, se disponível, Abrir como App Web. Confirme em Adicionar."
 ]:android?[
  "Abra redacaosa.com.br no Chrome.",
  "Toque no menu de três pontos.",
  "Escolha Instalar aplicativo ou Adicionar à tela inicial e confirme."
 ]:[
  "No Chrome ou Edge, procure o ícone de instalação na barra de endereço.",
  "Se não aparecer, abra o menu do navegador e procure Instalar este site como aplicativo."
 ];
 return <section className={variant==="home"?"mx-auto w-full max-w-7xl px-4 py-3 sm:px-6":"w-full"} aria-label="Instalar aplicativo">
  <div className="rounded-2xl border border-[#286273]/40 bg-[#103442] text-white shadow-sm p-3.5 sm:p-4">
   <div className="flex items-center gap-3">
    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white/10"><Smartphone size={21} aria-hidden/></span>
    <div className="min-w-0 flex-1"><p className="text-sm font-bold">Redações S.A. no seu celular</p><p className="mt-0.5 text-xs text-[#cae3e6]">Adicione à tela inicial e acesse seus estudos como um aplicativo.</p></div>
    <button type="button" disabled={busy} onClick={()=>void install()} className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#d0fae7] px-3 py-2.5 text-xs font-bold text-[#103442] sm:text-sm disabled:opacity-60"><Download size={16} aria-hidden/><span className="hidden sm:inline">Instalar aplicativo</span><span className="sm:hidden">Instalar</span></button>
   </div>
   {show&&<div className="mt-3 rounded-xl border border-white/20 bg-black/10 p-3 text-sm" role="region" aria-label="Instruções de instalação">
     <div className="flex items-center justify-between gap-2"><p className="flex items-center gap-2 font-bold">{ios?<Share2 size={16}/>:<Download size={16}/>} Instalar na tela inicial</p><button type="button" aria-label="Fechar instruções" onClick={()=>setShow(false)} className="rounded-lg p-1.5 hover:bg-white/10"><X size={18}/></button></div>
     <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-xs leading-relaxed text-[#e5f3f4]">{instructions.map(s=><li key={s}>{s}</li>)}</ol>
   </div>}
  </div>
 </section>;
}
