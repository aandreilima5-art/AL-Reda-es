"use client";
import {useEffect,useRef,useState} from "react";
import {createSupabaseBrowserClient} from "@/lib/supabase/client";
import {Mic,Paperclip,Square,X} from "lucide-react";
export type MediaInput={path:string;name:string;mime:string};
const extensions:Record<string,string>={"application/pdf":"pdf","image/jpeg":"jpg","image/png":"png","image/webp":"webp","audio/webm":"webm","audio/ogg":"ogg","audio/mp4":"m4a","audio/mpeg":"mp3","audio/wav":"wav","audio/x-wav":"wav","audio/aac":"aac","audio/m4a":"m4a","audio/x-m4a":"m4a"};
const fallback:Record<string,string>={pdf:"application/pdf",jpg:"image/jpeg",jpeg:"image/jpeg",png:"image/png",webp:"image/webp",mp3:"audio/mpeg",m4a:"audio/mp4",aac:"audio/aac",ogg:"audio/ogg",wav:"audio/wav",webm:"audio/webm"};
export default function MediaComposer({onChange,onBusy,disabled=false}:{onChange?:(media:MediaInput[])=>void;onBusy?:(busy:boolean)=>void;disabled?:boolean}){
 const [items,setItems]=useState<(MediaInput&{preview:string})[]>([]),[busy,setBusy]=useState(false),[recording,setRecording]=useState(false),[error,setError]=useState("");
 const input=useRef<HTMLInputElement>(null),container=useRef<HTMLDivElement>(null),recorder=useRef<MediaRecorder|null>(null),stream=useRef<MediaStream|null>(null),timer=useRef<ReturnType<typeof setTimeout>|null>(null),live=useRef(true),locked=useRef(false),itemsRef=useRef(items);
 useEffect(()=>{live.current=true;return()=>{live.current=false;if(timer.current)clearTimeout(timer.current);stream.current?.getTracks().forEach(t=>t.stop());itemsRef.current.forEach(i=>URL.revokeObjectURL(i.preview));const paths=itemsRef.current.map(i=>i.path);if(paths.length)void createSupabaseBrowserClient().storage.from("monitoring-media").remove(paths);}},[]);
 useEffect(()=>{const form=container.current?.closest("form");const guard=(e:Event)=>{if(locked.current){e.preventDefault();e.stopImmediatePropagation();setError("Aguarde o envio do arquivo ou finalize a gravação.");}};form?.addEventListener("submit",guard,true);return()=>form?.removeEventListener("submit",guard,true);},[]);
 function change(next:typeof items){itemsRef.current=next;setItems(next);onChange?.(next.map(({preview,...m})=>m));}
 function lock(value:boolean){locked.current=value;setBusy(value);onBusy?.(value);}
 async function upload(file:File){
  const mime=(file.type.split(";")[0]||fallback[file.name.split(".").pop()?.toLowerCase()||""]),ext=extensions[mime];
  if(!ext||!file.size||file.size>10*1024*1024){setError("Use áudio, PDF ou imagem JPG, PNG ou WEBP de até 10 MB.");lock(false);return;}
  if(itemsRef.current.length>=2){setError("Limite de dois anexos por mensagem.");lock(false);return;}
  lock(true);setError("");
  try{const s=createSupabaseBrowserClient(),{data:{user}}=await s.auth.getUser();if(!user)throw Error("Entre novamente na plataforma.");
   const path=user.id+"/"+crypto.randomUUID()+"."+ext;
   const {error:e}=await s.storage.from("monitoring-media").upload(path,file,{contentType:mime,upsert:false});
   if(e)throw Error("Não foi possível enviar o arquivo.");
   if(!live.current){await s.storage.from("monitoring-media").remove([path]);return;}
   change([...itemsRef.current,{path,name:file.name.slice(0,180)||"Anexo",mime,preview:URL.createObjectURL(file)}]);
  }catch(e){setError(e instanceof Error?e.message:"Erro no envio.");}finally{lock(false);}
 }
 async function start(){
  if(locked.current||disabled)return;setError("");lock(true);
  try{if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)throw Error("Este navegador não permite gravar áudio. Você pode anexar um áudio pronto.");
   const media=await navigator.mediaDevices.getUserMedia({audio:true});stream.current=media;
   if(!live.current){media.getTracks().forEach(t=>t.stop());return;}
   const preferred=["audio/webm;codecs=opus","audio/mp4","audio/ogg;codecs=opus"].find(t=>MediaRecorder.isTypeSupported(t));
   const r=preferred?new MediaRecorder(media,{mimeType:preferred}):new MediaRecorder(media);recorder.current=r;const chunks:Blob[]=[];
   r.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
   r.onstop=()=>{if(timer.current)clearTimeout(timer.current);media.getTracks().forEach(t=>t.stop());setRecording(false);if(!live.current)return;const mime=r.mimeType.split(";")[0]||"audio/webm";void upload(new File(chunks,"Áudio."+ (extensions[mime]||"webm"),{type:mime}));};
   r.onerror=()=>{media.getTracks().forEach(t=>t.stop());setRecording(false);lock(false);setError("Não foi possível gravar o áudio.");};
   r.start();setRecording(true);timer.current=setTimeout(()=>{if(r.state==="recording")r.stop();},180000);
  }catch(e){stream.current?.getTracks().forEach(t=>t.stop());setError(e instanceof Error?e.message:"Permita o uso do microfone ou anexe um áudio.");lock(false);}
 }
 async function remove(i:typeof items[number]){if(locked.current)return;lock(true);try{const {error:e}=await createSupabaseBrowserClient().storage.from("monitoring-media").remove([i.path]);if(e)throw e;URL.revokeObjectURL(i.preview);change(itemsRef.current.filter(m=>m.path!==i.path));}catch{setError("Não foi possível remover o anexo.");}finally{lock(false);}}
 return <div ref={container} className="mt-2 space-y-2 rounded-xl border border-[var(--rsa-line)] p-3">
  <input type="hidden" name="media" value={JSON.stringify(items.map(({preview,...m})=>m))}/>
  <div className="flex flex-wrap items-center gap-2">
   {recording?<button type="button" onClick={()=>recorder.current?.state==="recording"&&recorder.current.stop()} className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white"><Square size={14}/> Finalizar e enviar áudio</button>:<button type="button" disabled={busy||disabled||items.length>=2} onClick={()=>void start()} className="inline-flex items-center gap-2 rounded-lg border border-[var(--rsa-line)] px-3 py-2 text-xs font-semibold disabled:opacity-40"><Mic size={15}/> Gravar áudio</button>}
   <button type="button" disabled={busy||disabled||items.length>=2} onClick={()=>input.current?.click()} className="inline-flex items-center gap-2 rounded-lg border border-[var(--rsa-line)] px-3 py-2 text-xs font-semibold disabled:opacity-40"><Paperclip size={15}/> Anexar arquivo</button>
   <input ref={input} type="file" accept="audio/*,.pdf,.jpg,.jpeg,.png,.webp" className="hidden" onChange={e=>{const f=e.target.files?.[0];e.target.value="";if(f)void upload(f);}}/>
  </div>
  {items.map(i=><div key={i.path} className="rounded-lg border border-[var(--rsa-line)] p-2"><div className="flex items-center justify-between gap-2 text-xs"><span className="break-all">{i.name}</span><button type="button" disabled={busy||disabled} onClick={()=>void remove(i)} aria-label="Remover anexo"><X size={16}/></button></div>{i.mime.startsWith("audio/")&&<audio controls preload="metadata" src={i.preview} className="mt-2 h-9 w-full"/>}</div>)}
  <p className="text-xs opacity-70">{recording?"Gravando · até 3 minutos":busy?"Enviando arquivo…":"Áudio, foto ou PDF · até 2 anexos de 10 MB cada."}</p>
  {error&&<p role="alert" className="text-xs text-red-500">{error}</p>}
 </div>;
}
