export default function QuestionAttachment({name,url}:{name:string|null;url?:string}) {
  return <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-[#0a2032] p-3 text-sm">
    <span className="text-lg text-[#69f0c4]" aria-hidden="true">▤</span><span className="min-w-0 flex-1 break-all text-slate-300">{name||"Arquivo anexado"}</span>
    {url?<a href={url} target="_blank" rel="noopener noreferrer" className="rounded-lg bg-[#20d6a0]/15 px-3 py-2 text-xs font-bold text-[#69f0c4]">Abrir anexo ↗</a>:<span className="text-xs text-slate-400">Anexo indisponível</span>}
  </div>;
}