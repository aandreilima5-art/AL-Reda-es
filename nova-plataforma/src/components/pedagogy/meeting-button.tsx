"use client";
import {useState,useTransition} from "react";
import {getBookingRoom} from "@/app/student/agendamentos/room-action";
export default function MeetingButton({service,id}:{service:string;id:string}){
 const [pending,start]=useTransition();const [msg,setMsg]=useState("");
 function join(){
  // Open synchronously so browsers do not block the tab during the RPC.
  const tab=window.open("about:blank","_blank");if(tab)tab.opener=null;
  start(async()=>{try{const url=await getBookingRoom(service,id);if(url){if(tab)tab.location.href=url;else setMsg("Permita a abertura de novas abas e tente novamente.");}else{tab?.close();setMsg("A sala ainda não está liberada ou o profissional não cadastrou o link. Tente a partir de 10 minutos antes do atendimento.");}}catch{tab?.close();setMsg("Não foi possível verificar a sala. Tente novamente.");}});
 }
 return <div className="mt-3"><button type="button" disabled={pending} onClick={join} className="rounded-lg bg-[#174638] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{pending?"Verificando…":"Entrar na sala ↗"}</button>{msg&&<p role="status" className="mt-1 text-xs">{msg}</p>}</div>;
}
