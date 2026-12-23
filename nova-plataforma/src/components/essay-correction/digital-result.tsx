"use client";
import type {CSSProperties} from "react";
import {type DigitalFeedback,type DocumentSource} from "@/lib/digital-essay";
import EssayDocumentViewer from "./document-viewer";

type Score={criterion_id:string;title:string;score:number|null;max_score:number};
export default function EssayDigitalResult({digital,source,audioUrl,scores}:{digital:DigitalFeedback;source:DocumentSource|null;audioUrl:string|null;scores:Score[]}){
 const labels=Object.fromEntries(scores.map(s=>[s.criterion_id,s.title]));
 return <section className="space-y-5">
  <div className="rsa-work-panel rounded-2xl border p-3 sm:p-4"><h3 className="mb-3 text-lg font-semibold">Redação com as marcações do corretor</h3>
   {source?<EssayDocumentViewer source={source} marks={digital.marks} colors={digital.colors} labels={labels}/>:<p role="status" className="rounded-lg bg-amber-50 p-3 text-sm">Não foi possível abrir o original. Atualize a página para renovar o acesso.</p>}
  </div>
  {scores.some(s=>digital.criterionFeedback[s.criterion_id])&&<div className="rsa-work-panel rounded-2xl border p-4"><h3 className="mb-3 font-semibold">Devolutiva por competência</h3><div className="grid gap-3 sm:grid-cols-2">{scores.filter(s=>digital.criterionFeedback[s.criterion_id]).map(s=><article key={s.criterion_id} className="rsa-digital-criterion rounded-xl border border-[var(--rsa-line)] p-3" style={{"--criterion-color":digital.colors[s.criterion_id]||"#4b5563"} as CSSProperties}><p className="font-semibold text-sm">{s.title}</p><p className="mt-1 text-xs font-semibold text-[var(--rsa-muted)]">{s.score??"—"} / {s.max_score}</p><p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6">{digital.criterionFeedback[s.criterion_id]}</p></article>)}</div></div>}
  {audioUrl&&<div className="rsa-work-panel rounded-2xl border p-4"><h3 className="mb-2 font-semibold">Áudio do corretor</h3><audio controls preload="metadata" src={audioUrl} className="w-full"/><a href={audioUrl} target="_blank" rel="noreferrer" className="mt-2 inline-block text-xs font-semibold text-[var(--rsa-link)] underline">Abrir áudio</a></div>}
 </section>;
}
