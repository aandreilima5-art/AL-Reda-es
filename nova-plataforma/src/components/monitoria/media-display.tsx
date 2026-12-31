import type {MediaRow} from "@/lib/supabase/monitoring-media";
export default function MediaDisplay({media,id,side}:{media:MediaRow[];id:string;side:"question"|"answer"}){
 const items=media.filter(m=>m.record_id===id&&m.side===side);
 if(!items.length)return null;
 return <div className="mt-2 grid gap-2">{items.map(m=><div key={m.path} className="rounded-lg border border-[var(--rsa-line)] p-2 text-sm">{!m.url?<span>Arquivo indisponível. Atualize a página.</span>:m.mime.startsWith("audio/")?<><p className="mb-1 text-xs font-semibold">Áudio</p><audio controls preload="none" src={m.url} className="h-10 w-full max-w-md"/></>:<a className="font-semibold underline" href={m.url} target="_blank" rel="noreferrer">{m.mime==="application/pdf"?"PDF":"Imagem"} · {m.name}</a>}</div>)}</div>;
}
