"use client";
import {useRef,useState,type ReactNode} from "react";
import {submitEssaySafely} from "./actions";

export default function EssaySubmitForm({requestId,children}:{requestId:string;children:ReactNode}){
 const token=useRef(requestId);
 const lock=useRef(false);
 const [pending,setPending]=useState(false);
 const [message,setMessage]=useState("");
 return <form className="mt-6 space-y-5" onSubmit={async e=>{
   e.preventDefault();
   if(lock.current)return;
   lock.current=true;setPending(true);setMessage("");
   const data=new FormData(e.currentTarget);
   data.set("submission_request_id",token.current);
   try{const result=await submitEssaySafely(data);if(result?.message)setMessage(result.message);}
   catch{setMessage("Não foi possível confirmar o envio. Tente novamente neste mesmo formulário para não duplicar a cobrança.");}
   finally{lock.current=false;setPending(false);}
 }}>
   {children}
   {message&&<p role="alert" className="rounded-xl bg-red-100 p-3 text-sm text-red-900">{message}</p>}
   <button type="submit" disabled={pending} className="rounded-xl bg-[#174638] px-6 py-3 text-sm font-semibold text-white hover:bg-[#205b49] disabled:cursor-wait disabled:opacity-60">{pending?"Enviando…":"Enviar para correção"}</button>
 </form>;
}
