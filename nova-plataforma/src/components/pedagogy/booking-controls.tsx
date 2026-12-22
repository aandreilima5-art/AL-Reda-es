"use client";
import {useState,useTransition} from "react";
import {useRouter} from "next/navigation";
import {changeStudentBooking} from "@/app/student/agendamentos/actions";
export default function BookingControls({service,id,options,manual=false}:{service:string;id:string;options?:{value:string;label:string}[];manual?:boolean}){
 const router=useRouter();const [next,setNext]=useState("");const [msg,setMsg]=useState("");const [pending,start]=useTransition();
 function submit(reschedule:boolean){
  if(!window.confirm(reschedule?"Confirmar alteração de horário?":"Confirmar cancelamento deste atendimento?"))return;
  const fd=new FormData();fd.set("service",service);fd.set("booking_id",id);fd.set("operation",reschedule?"reschedule":"cancel");fd.set("new_slot",next);
  start(async()=>{setMsg("");try{await changeStudentBooking(fd);setNext("");setMsg(reschedule?"Reagendamento registrado.":"Cancelamento registrado.");router.refresh();}catch(e){setMsg(e instanceof Error?e.message:"Não foi possível alterar. Tente novamente.");}});
 }
 return <div className="mt-3 space-y-2 border-t border-[#dce4dc] pt-3">
 <button type="button" disabled={pending} onClick={()=>submit(false)} className="rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 disabled:opacity-50">Cancelar</button>
 {(manual||!!options?.length)&&<div className="flex flex-wrap gap-2">
 {manual?<input aria-label="Novo horário (horário de Recife)" type="datetime-local" value={next} onChange={e=>setNext(e.target.value)} className="min-w-0 rounded-lg border bg-white p-2 text-xs text-[#20382d]"/>:<select aria-label="Novo horário" value={next} onChange={e=>setNext(e.target.value)} className="min-w-0 max-w-full rounded-lg border bg-white p-2 text-xs text-[#20382d]"><option value="">Selecione o novo horário</option>{options?.map(x=><option key={x.value} value={x.value}>{x.label}</option>)}</select>}
 <button type="button" disabled={pending||!next} onClick={()=>submit(true)} className="rounded-lg bg-[#7656a8] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">Reagendar</button></div>}
 <p className="text-xs opacity-80">{manual?"O professor deverá confirmar o novo horário.":"Alterações gratuitas antes do início do atendimento."}</p>
 {msg&&<p role="status" className="text-xs font-semibold">{msg}</p>}
 </div>;
}
