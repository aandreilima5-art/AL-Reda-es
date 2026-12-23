"use client";
import Link from "next/link";
import {useRouter} from "next/navigation";
export default function StartSession({studentId,service,meeting,bookingId,compact=false}:{studentId:string;service:string;meeting?:string|null;bookingId?:string;compact?:boolean}){
 const router=useRouter();
 const href="/profissional/aluno/"+studentId+"?tab=prontuario&service="+encodeURIComponent(service)+(bookingId?"&booking="+encodeURIComponent(bookingId):"");
 let safe:string|null=null;
 try{const url=new URL(meeting||"");if(url.protocol==="https:"&&!url.username&&!url.password)safe=url.href;}catch{}
 return <div className={(compact?"":"mt-3 ")+"flex flex-wrap gap-2"}>
 {safe?<button type="button" onClick={()=>{window.open(safe!,"_blank","noopener,noreferrer");router.push(href);}} className={compact?"rounded-xl border border-[var(--rsa-line)] bg-[var(--rsa-accent-soft)] px-4 py-2.5 text-sm font-semibold text-[var(--rsa-link)]":"rounded-lg bg-[#7656a8] px-4 py-2 text-sm font-semibold text-white"}>Iniciar atendimento ↗</button>:null}
 <Link href={href} className={compact?"rounded-xl border border-[var(--rsa-line)] bg-[var(--rsa-surface)] px-4 py-2.5 text-sm font-semibold":"rounded-lg border border-[#dce4dc] px-4 py-2 text-sm font-semibold"}>Abrir prontuário</Link>
 </div>;
}
