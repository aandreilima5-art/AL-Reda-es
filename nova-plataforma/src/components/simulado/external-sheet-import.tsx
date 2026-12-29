"use client";
import {useState} from "react";
import {Copy,ExternalLink,ClipboardList} from "lucide-react";
import {sheetPrompt,parseSheetAnswers,type SheetPosition} from "@/lib/simulado-sheet-import";

export default function ExternalSheetImport({positions,alternatives,onImport,disabled=false}:{positions:SheetPosition[];alternatives:string;onImport:(answers:string[])=>void;disabled?:boolean}){
  const [raw,setRaw]=useState(""),[message,setMessage]=useState("");
  const prompt=sheetPrompt(positions,alternatives);
  function apply(){
    try{
      const answers=parseSheetAnswers(raw,positions,alternatives);
      onImport(answers);
      const uncertain=answers.filter(a=>a==="?").length;
      setMessage(uncertain?uncertain+" marcação(ões) incerta(s). Revise-as no arquivo original e selecione as respostas manualmente.":"Cartão preenchido. Confira todas as marcações com o arquivo original antes de salvar.");
    }catch(e){setMessage(e instanceof Error?e.message:"Não foi possível importar as respostas.");}
  }
  return <details open className="space-y-3 rounded-xl border border-[var(--rsa-line)] bg-[var(--rsa-surface)] p-4">
    <summary className="cursor-pointer font-semibold"><span className="inline-flex items-center gap-2"><ClipboardList size={17}/> Preencher cartão com IA externa</span></summary>
    <ol className="list-decimal space-y-1 pl-5 text-sm text-[var(--rsa-muted)]">
      <li>Abra o cartão enviado. Recorte ou oculte nome, documento, QR code e outros dados identificáveis antes de anexar à IA.</li>
      <li>Copie o prompt e envie-o junto com a imagem anonimizada no ChatGPT ou Claude.</li>
      <li>Cole o JSON recebido aqui, preencha o cartão e confira as marcações antes de publicar.</li>
    </ol>
    <div className="flex flex-wrap gap-2">
      <button type="button" disabled={disabled} onClick={async()=>{try{await navigator.clipboard.writeText(prompt);setMessage("Prompt copiado.");}catch{setMessage("Selecione e copie o prompt manualmente.");}}} className="rsa-action inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold"><Copy size={15}/> Copiar prompt</button>
      <a href="https://chatgpt.com/" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-[var(--rsa-line)] px-3 py-2 text-sm font-semibold">Abrir ChatGPT <ExternalLink size={14}/></a>
      <a href="https://claude.ai/new" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-[var(--rsa-line)] px-3 py-2 text-sm font-semibold">Abrir Claude <ExternalLink size={14}/></a>
    </div>
    <details><summary className="cursor-pointer text-sm font-medium">Ver prompt completo</summary><textarea readOnly value={prompt} rows={5} aria-label="Prompt para leitura do cartão" className="mt-2 w-full rounded-lg border border-[var(--rsa-line)] bg-[var(--rsa-bg)] p-2 text-xs"/></details>
    <label className="block text-sm font-semibold">Resposta JSON da IA<textarea value={raw} onChange={e=>setRaw(e.target.value)} disabled={disabled} maxLength={100000} rows={5} placeholder={'[{"number":'+(positions[0]?.number??1)+',"answer":"A"}, ...]'} className="mt-1 block w-full rounded-lg border border-[var(--rsa-line)] bg-[var(--rsa-bg)] p-3 font-mono text-xs"/></label>
    <div className="flex flex-wrap items-center gap-3">
      <label className="text-xs">Ou carregar JSON<input type="file" accept=".json,application/json" disabled={disabled} className="mt-1 block max-w-full text-xs" onChange={async e=>{const f=e.target.files?.[0];if(!f)return;if(f.size>100000){setMessage("Arquivo muito grande.");return;}try{setRaw(await f.text());setMessage("Arquivo carregado. Clique em Preencher cartão.");}catch{setMessage("Não foi possível ler o arquivo.");}e.target.value="";}}/></label>
      <button type="button" disabled={disabled||!raw.trim()} onClick={apply} className="rsa-action rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-50">Preencher cartão automaticamente</button>
    </div>
    {message&&<p role="status" className="text-sm">{message}</p>}
    <p className="text-xs text-[var(--rsa-muted)]">A plataforma não envia arquivos à IA e não usa chave de API. A IA só transcreve; o gabarito oficial e o cálculo dos resultados permanecem na plataforma.</p>
  </details>;
}
