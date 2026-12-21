"use client";

import { useEffect, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { confirmationCallback, signupErrorMessage } from "@/lib/auth/confirmation";

export default function ResendConfirmation({email,dark=false,initialCooldown=0}:{email:string;dark?:boolean;initialCooldown?:number}) {
  const [message,setMessage]=useState("");
  const [error,setError]=useState(false);
  const [pending,setPending]=useState(false);
  const [cooldown,setCooldown]=useState(initialCooldown);
  useEffect(()=>{
    if(cooldown<=0)return;
    const timer=window.setTimeout(()=>setCooldown(n=>Math.max(0,n-1)),1000);
    return()=>window.clearTimeout(timer);
  },[cooldown]);
  async function resend(){
    setMessage("");setError(false);
    const address=email.trim().toLowerCase();
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)){setError(true);setMessage("Informe seu e-mail acima.");return;}
    setPending(true);
    try{
      const supabase=createSupabaseBrowserClient();
      const next=new URLSearchParams(window.location.search).get("next");
      const {error:resendError}=await supabase.auth.resend({type:"signup",email:address,options:{emailRedirectTo:confirmationCallback(window.location.origin,next)}});
      if(resendError){
        setError(true);setMessage(signupErrorMessage(resendError.code,resendError.message)||"Não foi possível reenviar a confirmação agora. Tente novamente em instantes.");
        if(resendError.status===429)setCooldown(60);
      }else{setMessage("Se existir um cadastro pendente para este e-mail, um novo link será enviado. Confira também o spam.");setCooldown(60);}
    }catch{setError(true);setMessage("Não foi possível conectar. Tente novamente.");}
    finally{setPending(false);}
  }
  return <div className="space-y-2">
    <button type="button" onClick={resend} disabled={pending||cooldown>0} className={"text-sm font-semibold underline underline-offset-2 disabled:opacity-50 "+(dark?"text-[#69f0c4]":"text-[#477763]")}>{pending?"Reenviando…":cooldown>0?`Reenviar confirmação (${cooldown}s)`:"Reenviar e-mail de confirmação"}</button>
    {message&&<p role={error?"alert":"status"} className={"text-xs leading-relaxed "+(dark?(error?"text-red-200":"text-emerald-200"):(error?"text-red-700":"text-[#477763]"))}>{message}</p>}
  </div>;
}
