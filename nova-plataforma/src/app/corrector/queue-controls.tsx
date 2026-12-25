"use client";

import {useEffect} from "react";
import {useRouter} from "next/navigation";
import {useFormStatus} from "react-dom";

export function QueueRefresh(){
  const router=useRouter();
  useEffect(()=>{
    let lastRefresh=Date.now();
    const refresh=()=>{if(document.visibilityState==="visible"&&Date.now()-lastRefresh>=25000){lastRefresh=Date.now();router.refresh();}};
    const interval=window.setInterval(refresh,30000);
    window.addEventListener("focus",refresh);
    document.addEventListener("visibilitychange",refresh);
    return ()=>{window.clearInterval(interval);window.removeEventListener("focus",refresh);document.removeEventListener("visibilitychange",refresh);};
  },[router]);
  return null;
}

export function ClaimButton({disabled}:{disabled:boolean}){
  const {pending}=useFormStatus();
  return <button type="submit" disabled={pending||disabled} className="rounded-xl bg-[#174638] px-4 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">{pending?"Assumindo…":"Assumir correção"}</button>;
}
