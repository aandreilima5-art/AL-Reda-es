"use client";
import Link from "next/link";
import {useRouter} from "next/navigation";
export default function StartSession({studentId,service,meeting,bookingId}:{studentId:string;service:string;meeting?:string|null;bookingId?:string}){
 const router=useRouter();
 const href="/profissional/aluno/"+studentId+"?tab=prontuario&service="+encodeURIComponent(service)+(bookingId?"&booking="+encodeURIComponent(bookingId):"");
 let safe:string|null=null;
 try{const url=new URL(meeting||"");if(url.protocol==="https:"&&!url.username&&!url.password)safe=url.href;}catch{}
 return <div className="mt-3 flex flex-wrap gap-2">
 {safe?<button type="button" onClick={()=>{window.open(safe!,"_blank","noopener,noreferrer");router.push(href);}} className="rounded-lg bg-[#7656a8] px-4 py-2 text-sm font-semibold text-white">Iniciar atendimento ↗</button>:null}
 <Link href={href} className="rounded-lg border border-[#dce4dc] px-4 py-2 text-sm font-semibold">Abrir prontuário</Link>
 </div>;
}
