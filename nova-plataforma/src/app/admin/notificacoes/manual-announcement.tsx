"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Mail, Send, Eye } from "lucide-react";
import { prepareManualAnnouncement, sendManualAnnouncement } from "./actions";

const audiences=[
  ["students","Alunos cadastrados"],
  ["accounts","Contas cadastradas sem plano"],
  ["team","Perfis administrativos e profissionais"],
  ["all","Todos os cadastros"],
  ["me","Somente para mim (teste)"]
] as const;
const templates=[
  {label:"Feliz Natal",subject:"Feliz Natal! 🎄",message:"Desejamos a você e à sua família um Natal de paz, alegria e esperança. Que este momento renove suas forças para os próximos desafios.\n\nCom carinho,\nEquipe Redações S.A."},
  {label:"Feliz Ano Novo",subject:"Feliz Ano Novo! ✨",message:"Que o novo ano seja repleto de oportunidades, conquistas e aprendizado. Seguimos juntos na sua preparação!\n\nCom carinho,\nEquipe Redações S.A."}
];

export default function ManualAnnouncement({enabled}:{enabled:boolean}) {
  const router=useRouter();
  const [audience,setAudience]=useState("students");
  const [subject,setSubject]=useState("");
  const [message,setMessage]=useState("");
  const [preview,setPreview]=useState<{count:number;token:string}|null>(null);
  const [sent,setSent]=useState<number|null>(null);
  const [error,setError]=useState("");
  const [busy,startTransition]=useTransition();
  const draft={audience,subject,message};
  const resetPreview=()=>{setPreview(null);setSent(null);setError("");};
  function prepare() {
    if(busy||!enabled)return;
    setError("");
    startTransition(async()=>{
      try{
        const result=await prepareManualAnnouncement(draft);
        if(result.ok)setPreview({count:result.count,token:result.token});
        else setError(result.error);
      }catch{setError("Não foi possível revisar o aviso. Confira sua conexão e tente novamente.");}
    });
  }
  function send() {
    if(!preview||busy||!enabled||sent!==null)return;
    setError("");
    startTransition(async()=>{
      try{
        const result=await sendManualAnnouncement(draft,preview.token,preview.count);
        if(result.ok){setSent(result.count);setPreview(null);router.refresh();}
        else {setError(result.error);}
      }catch{
        setError("Não foi possível confirmar o envio. Consulte o histórico antes de reenviar. Você pode tentar novamente com esta mesma confirmação.");
      }
    });
  }
  const locked=busy||!!preview||sent!==null;
  const fieldClass="mt-1.5 w-full rounded-xl border border-[#dce5dc] bg-white px-3 py-2.5 text-sm text-[#20382d] focus:outline-none focus:ring-2 focus:ring-[#477763]/30 disabled:opacity-70";
  return <section className="mt-6 rounded-2xl border border-[#dce5dc] bg-white p-5 sm:p-7" id="avisos-por-email">
    <div className="flex items-start gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#eef4ee] text-[#477763]"><Mail size={20}/></span><div><h2 className="text-xl font-bold text-[#174638]">Enviar aviso por e-mail</h2><p className="mt-1 text-sm text-[#68756d]">Escreva um comunicado personalizado aos alunos ou a outros públicos da plataforma.</p></div></div>
    {!enabled&&<p role="alert" className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">Para enviar, confira o Resend e ative E-mail em Avisos administrativos nas preferências abaixo.</p>}
    <div className="mt-5 flex flex-wrap gap-2">{templates.map(template=><button key={template.label} type="button" disabled={locked} onClick={()=>{setSubject(template.subject);setMessage(template.message);resetPreview();}} className="rounded-full border border-[#dce5dc] px-3 py-1.5 text-xs font-semibold text-[#477763] disabled:opacity-50">{template.label}</button>)}</div>
    <form className="mt-4 space-y-4" onSubmit={e=>{e.preventDefault();prepare();}}>
      <label className="block text-sm font-semibold text-[#174638]">Destinatários<select value={audience} disabled={locked} onChange={e=>{setAudience(e.target.value);resetPreview();}} className={fieldClass}>{audiences.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select><span className="mt-1 block text-xs font-normal text-[#68756d]">Somente e-mails confirmados; cada pessoa recebe sua própria mensagem. Se o canal Interna estiver ativo em Avisos administrativos, o aviso também aparecerá na plataforma.</span></label>
      <label className="block text-sm font-semibold text-[#174638]">Assunto<input required maxLength={150} value={subject} disabled={locked} onChange={e=>{setSubject(e.target.value);resetPreview();}} placeholder="Ex.: Feliz Natal!" className={fieldClass}/></label>
      <label className="block text-sm font-semibold text-[#174638]">Mensagem<textarea required rows={6} maxLength={3000} value={message} disabled={locked} onChange={e=>{setMessage(e.target.value);resetPreview();}} placeholder="Escreva a mensagem que será enviada..." className={fieldClass}/><span className="mt-1 block text-right text-xs font-normal text-[#68756d]">{message.length}/3000</span></label>
      {error&&<p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {sent===null&&!preview&&<button type="submit" disabled={busy||!enabled||!subject.trim()||!message.trim()} className="inline-flex items-center gap-2 rounded-lg bg-[#174638] px-5 py-3 text-sm font-semibold text-white disabled:opacity-50"><Eye size={17}/>{busy?"Consultando destinatários…":"Revisar e-mail"}</button>}
      {preview&&<div className="rounded-xl border border-[#a9c4b4] bg-[#f5f6f1] p-4 sm:p-5" role="region" aria-label="Revisão do e-mail">
        <h3 className="font-bold text-[#174638]">Confirmar envio para {preview.count} {preview.count===1?"destinatário":"destinatários"}</h3>
        <p className="mt-1 text-xs text-[#68756d]">{audiences.find(item=>item[0]===audience)?.[1]} · E-mail individual</p>
        <div className="mt-4 rounded-lg border border-[#dce5dc] bg-white p-4"><p className="text-xs font-bold uppercase tracking-wide text-[#477763]">Redações S.A.</p><p className="mt-2 break-words font-bold text-[#20382d]">{subject.trim()}</p><p className="mt-3 whitespace-pre-wrap break-words text-sm leading-relaxed text-[#20382d]">{message.trim()}</p><p className="mt-4 text-xs font-semibold text-[#477763]">Acessar plataforma</p></div>
        <p className="mt-3 text-xs text-[#68756d]">Ao confirmar, o aviso será registrado na fila de e-mails. Não é possível cancelar mensagens já aceitas pelo provedor.</p>
        <div className="mt-4 flex flex-wrap gap-2"><button type="button" disabled={busy} onClick={()=>{setPreview(null);setError("");}} className="rounded-lg border border-[#477763] px-4 py-2.5 text-sm font-semibold text-[#174638] disabled:opacity-50">Editar aviso</button><button type="button" disabled={busy||!enabled} onClick={send} className="inline-flex items-center gap-2 rounded-lg bg-[#174638] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"><Send size={17}/>{busy?"Registrando envio…":"Confirmar e enviar"}</button></div>
      </div>}
      {sent!==null&&<div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800"><p className="font-bold">Aviso registrado na fila para {sent} {sent===1?"destinatário":"destinatários"}.</p><p className="mt-1">Acompanhe os aceites, envios pendentes e falhas no histórico abaixo. Se necessário, processe os pendentes do próprio aviso.</p><div className="mt-3 flex flex-wrap gap-3"><button type="button" onClick={()=>router.refresh()} className="font-semibold underline">Atualizar histórico</button><button type="button" onClick={()=>{setSubject("");setMessage("");resetPreview();}} className="font-semibold underline">Novo aviso</button></div></div>}
    </form>
  </section>;
}
