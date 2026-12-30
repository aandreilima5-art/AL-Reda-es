"use client";
import {useRef,useState} from "react";
import {Copy,Check,ExternalLink} from "lucide-react";
export default function EntryLink({href,published}:{href:string;published:boolean}){
 const [copied,setCopied]=useState(false),[manual,setManual]=useState(false);
 const input=useRef<HTMLInputElement>(null);
 async function copy(){try{await navigator.clipboard.writeText(href);setCopied(true);setManual(false);}catch{input.current?.select();setManual(true);}}
 return <div className="space-y-2">
  <div className="flex flex-wrap gap-2"><input ref={input} aria-label="Link público da parceria" readOnly value={href} className="min-w-0 flex-1 rounded-lg border border-[var(--rsa-line)] bg-[var(--rsa-surface)] px-3 py-2.5 text-sm"/><button onClick={copy} type="button" className="inline-flex items-center gap-2 rounded-lg border border-[var(--rsa-line)] px-3 py-2.5 text-sm font-semibold">{copied?<Check size={16}/>:<Copy size={16}/>} {copied?"Copiado":"Copiar link"}</button>{published&&<a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-lg bg-[#174638] px-3 py-2.5 text-sm font-semibold text-white"><ExternalLink size={16}/> Abrir página</a>}</div>
  {manual&&<p role="status" className="text-sm opacity-70">Link selecionado. Copie pelo teclado ou pelo menu do dispositivo.</p>}
 </div>;
}
