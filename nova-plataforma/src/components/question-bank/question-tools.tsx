"use client";
import {useRef,useState,useTransition,type MouseEvent,type KeyboardEvent} from "react";
import {Flag,Highlighter,X} from "lucide-react";
import {reportQuestion} from "@/app/student/questoes/actions";
import {field,action,secondary} from "@/lib/question-bank/types";
export type MarkRange={start:number;end:number};
export type StudyTools={marks:MarkRange[];eliminated:number[]};
export const emptyTools:StudyTools={marks:[],eliminated:[]};

// Undo PDF soft wrapping while leaving explicit paragraphs, lists and short standalone lines.
export function formatQuestionStem(stem:string){
 const lines=stem.replace(/\r\n?/g,"\n").split("\n");
 let result=lines[0]||"";
 for(let i=1;i<lines.length;i++){
  const prev=lines[i-1].trim(),next=lines[i].trim();
  const list=/^(?:[IVXLCDM]+[.)]|[A-Ea-e][.)]|\d+[.)]|[•–—-]\s)/.test(next);
  const join=prev.length>=26&&!!next&&!list&&!/[:;]$/.test(prev)&&!/^\s{2,}\S/.test(lines[i]);
  result+=(join?" ":"\n")+(join?next:lines[i]);
 }
 return result;
}
function merge(ranges:MarkRange[],next:MarkRange){
 const result:MarkRange[]=[];
 for(const r of [...ranges,next].sort((a,b)=>a.start-b.start)){
  const last=result.at(-1);
  if(last&&r.start<=last.end)last.end=Math.max(last.end,r.end);else result.push({...r});
 }
 return result;
}
export function HighlightableStem({text,marks,onChange}:{text:string;marks:MarkRange[];onChange:(v:MarkRange[])=>void}){
 const ref=useRef<HTMLParagraphElement>(null),lastAdded=useRef(0);
 const addSelection=()=>{
  const el=ref.current,selection=window.getSelection();
  if(!el||!selection||selection.isCollapsed||!selection.rangeCount)return;
  const range=selection.getRangeAt(0);
  if(!el.contains(range.startContainer)||!el.contains(range.endContainer))return;
  const prefix=document.createRange();prefix.selectNodeContents(el);prefix.setEnd(range.startContainer,range.startOffset);
  let start=prefix.toString().length,end=start+range.toString().length;
  while(start<end&&/\s/.test(text[start]))start++;
  while(end>start&&/\s/.test(text[end-1]))end--;
  if(end<=start||end>text.length)return;
  selection.removeAllRanges();lastAdded.current=Date.now();onChange(merge(marks,{start,end}));
 };
 const remove=(m:MarkRange,e?:MouseEvent|KeyboardEvent)=>{if(Date.now()-lastAdded.current<250)return;if(e?.type==="click"&&!window.getSelection()?.isCollapsed)return;onChange(marks.filter(x=>x.start!==m.start||x.end!==m.end));};
 let cursor=0;
 const parts=marks.filter(m=>m.start>=0&&m.end<=text.length&&m.start<m.end).sort((a,b)=>a.start-b.start).map(m=>{
  const plain=text.slice(cursor,m.start);cursor=m.end;
  return <span key={m.start+":"+m.end}>{plain}<mark role="button" tabIndex={0} aria-label="Remover grifo" className="cursor-pointer rounded-sm bg-amber-300/75 text-slate-950" onClick={e=>remove(m,e)} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();remove(m,e);}}}>{text.slice(m.start,m.end)}</mark></span>;
 });
 return <div className="w-full min-w-0 space-y-2"><div className="flex flex-wrap items-center gap-2 text-xs text-[var(--rsa-muted)]"><button type="button" className="inline-flex items-center gap-1.5 rounded-md border border-[var(--rsa-line)] px-2 py-1.5 hover:bg-[var(--rsa-accent-soft)]" onPointerDown={e=>e.preventDefault()} onClick={addSelection}><Highlighter size={15}/> Grifar seleção</button><span>Selecione um trecho; toque no grifo para desfazer.</span>{!!marks.length&&<button type="button" className="ml-auto underline" onClick={()=>onChange([])}>Limpar grifos</button>}</div><p ref={ref} onMouseUp={addSelection} className="w-full whitespace-pre-wrap break-words text-[15px] leading-relaxed font-medium text-[var(--rsa-text)]">{parts}{text.slice(cursor)}</p></div>;
}
export const reportReasons:Record<string,string>={gabarito:"Gabarito incorreto",enunciado:"Erro no enunciado",alternativas:"Erro nas alternativas",imagem:"Imagem ou fórmula",classificacao:"Classificação da questão",outro:"Outro problema"};
export function ReportQuestion({id}:{id:string}){
 const [open,setOpen]=useState(false),[reason,setReason]=useState(""),[description,setDescription]=useState(""),[message,setMessage]=useState(""),[sent,setSent]=useState(false);const [pending,start]=useTransition();
 return <div className="space-y-2"><button type="button" className={secondary+" inline-flex items-center gap-2 !px-3 !py-2"} aria-expanded={open} onClick={()=>setOpen(v=>!v)}><Flag size={16}/> {sent?"Erro reportado":"Reportar erro"}</button>{open&&<form className="space-y-3 rounded-xl border border-[var(--rsa-line)] p-3" onSubmit={e=>{e.preventDefault();setMessage("");start(async()=>{const r=await reportQuestion(id,reason,description);if("error" in r){setMessage(r.error||"Não foi possível enviar o relato.");return;}setSent(true);setMessage(r.duplicate?"Você já enviou um relato sobre esta questão.":"Relato enviado à administração e aos monitores responsáveis.");});}}><div className="flex items-center justify-between gap-2"><strong className="text-sm">Reportar erro na questão</strong><button type="button" aria-label="Fechar relato" onClick={()=>setOpen(false)}><X size={18}/></button></div>{!sent&&<><label className="block text-sm">Motivo<select required className={field} value={reason} onChange={e=>setReason(e.target.value)}><option value="">Selecione o motivo</option>{Object.entries(reportReasons).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label><label className="block text-sm">Detalhes {reason==="outro"?"(obrigatório)":"(opcional)"}<textarea className={field} value={description} onChange={e=>setDescription(e.target.value)} rows={3} maxLength={2000} required={reason==="outro"} placeholder="Explique o que precisa ser revisto."/></label><button className={action} disabled={pending||!reason||(reason==="outro"&&!description.trim())}>{pending?"Enviando…":"Enviar relato"}</button></>}{message&&<p role="status" className="text-sm">{message}</p>}</form>}</div>;
}
