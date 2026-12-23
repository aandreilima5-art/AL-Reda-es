"use client";
import {useEffect,useRef,useState} from "react";
import {Mic,Square,Upload,Trash2} from "lucide-react";
import {AUDIO_TYPES,MAX_AUDIO_BYTES,audioMime} from "@/lib/digital-essay";
const button="rsa-digital-control inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-[var(--rsa-line)] px-3 py-2 text-xs font-semibold disabled:opacity-50";
const duration=(seconds:number)=>Math.floor(seconds/60).toString().padStart(2,"0")+":"+Math.floor(seconds%60).toString().padStart(2,"0");

export default function AudioFeedback({file,existingUrl,onFile,onRemove,disabled,onRecording}:{file:File|null;existingUrl:string|null;onFile:(file:File)=>void;onRemove:()=>void;disabled:boolean;onRecording:(busy:boolean)=>void}){
 const [recording,setRecording]=useState(false),[asking,setAsking]=useState(false),[seconds,setSeconds]=useState(0),[error,setError]=useState(""),[preview,setPreview]=useState<string|null>(null);
 const recorder=useRef<MediaRecorder|null>(null),stream=useRef<MediaStream|null>(null),timer=useRef<ReturnType<typeof setInterval>|null>(null),alive=useRef(true);
 const fileRef=useRef<HTMLInputElement>(null);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;if(timer.current)clearInterval(timer.current);if(recorder.current?.state==="recording"){recorder.current.onstop=null;recorder.current.stop();}stream.current?.getTracks().forEach(t=>t.stop());};},[]);
 useEffect(()=>{if(!file){setPreview(null);return;}const url=URL.createObjectURL(file);setPreview(url);return()=>URL.revokeObjectURL(url);},[file]);
 function stop(){if(recorder.current?.state==="recording")recorder.current.stop();}
 function accept(selected:File){
  if(!AUDIO_TYPES[audioMime(selected.type)]){setError("Use um áudio em MP3, M4A, WAV, OGG ou WebM.");return;}
  if(!selected.size||selected.size>MAX_AUDIO_BYTES){setError("O áudio precisa ter até 20 MB.");return;}
  setError("");onFile(selected);
 }
 async function start(){
  setError("");
  if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==="undefined"){setError("Este navegador não permite gravar áudio. Anexe um arquivo de áudio.");return;}
  setAsking(true);onRecording(true);
  try{
   const mic=await navigator.mediaDevices.getUserMedia({audio:true});
   if(!alive.current){mic.getTracks().forEach(t=>t.stop());return;}
   stream.current=mic;
   const mime=["audio/webm;codecs=opus","audio/mp4","audio/ogg;codecs=opus","audio/webm"].find(x=>MediaRecorder.isTypeSupported(x));
   const r=new MediaRecorder(mic,mime?{mimeType:mime}:undefined);
   recorder.current=r;const chunks:Blob[]=[];let bytes=0;let failed=false;
   r.ondataavailable=e=>{if(e.data.size){chunks.push(e.data);bytes+=e.data.size;if(bytes>MAX_AUDIO_BYTES&&r.state==="recording")r.stop();}};
   const finish=()=>{
    if(timer.current){clearInterval(timer.current);timer.current=null;}
    mic.getTracks().forEach(t=>t.stop());stream.current=null;recorder.current=null;
    if(!alive.current)return;
    setRecording(false);onRecording(false);
   };
   r.onerror=()=>{failed=true;setError("Falha ao gravar áudio. Tente novamente ou anexe um arquivo.");if(r.state==="recording")r.stop();else finish();};
   r.onstop=()=>{
    finish();if(!alive.current||failed)return;
    const type=audioMime(r.mimeType||chunks[0]?.type||"audio/webm"),ext=AUDIO_TYPES[type];
    if(!ext){setError("Formato não compatível. Anexe o áudio em um formato aceito.");return;}
    accept(new File(chunks,"devolutiva."+ext,{type}));
   };
   r.start(1000);setRecording(true);setSeconds(0);const started=Date.now();
   timer.current=setInterval(()=>{const elapsed=Math.floor((Date.now()-started)/1000);setSeconds(elapsed);if(elapsed>=600&&r.state==="recording")r.stop();},250);
  }catch(e){stream.current?.getTracks().forEach(t=>t.stop());stream.current=null;setError(e instanceof Error&&e.name==="NotAllowedError"?"Permissão do microfone não concedida. Libere o acesso ou anexe um áudio.":"Não foi possível acessar o microfone.");onRecording(false);}
  finally{if(alive.current)setAsking(false);}
 }
 return <section className="space-y-2">
  <h3 className="font-semibold">Devolutiva em áudio</h3><p className="text-xs text-[var(--rsa-muted)]">Grave pelo microfone ou anexe um áudio. Até 10 minutos de gravação e 20 MB por arquivo.</p>
  {recording?<div className="flex items-center gap-3 rounded-xl bg-red-50 p-3"><span className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-600"/><span className="font-semibold tabular-nums">{duration(seconds)}</span><button type="button" className={button+" ml-auto"} onClick={stop}><Square size={14}/> Parar</button></div>:<div className="flex flex-wrap gap-2"><button type="button" disabled={disabled||asking} onClick={start} className={button+" rsa-action"}><Mic size={16}/>{asking?"Aguardando microfone...":"Gravar áudio"}</button><button type="button" disabled={disabled||asking} className={button} onClick={()=>fileRef.current?.click()}><Upload size={15}/> Anexar áudio</button><input type="file" accept="audio/webm,audio/ogg,audio/mp4,audio/mpeg,audio/wav,audio/x-wav,audio/x-m4a,audio/aac,.m4a,.mp3,.wav,.ogg,.webm,.aac" ref={fileRef} className="sr-only" onChange={e=>{const f=e.target.files?.[0];if(f)accept(f);e.target.value="";}}/></div>}
  {(preview||existingUrl)&&!recording&&<div className="rounded-xl border border-[var(--rsa-line)] p-2"><p className="mb-2 text-xs font-semibold">{file?"Novo áudio, ainda não salvo":"Áudio salvo"}</p><audio key={preview||existingUrl} controls preload="metadata" src={preview||existingUrl||undefined} className="block w-full"/><button type="button" disabled={disabled||asking} onClick={onRemove} className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-[var(--rsa-danger)]"><Trash2 size={14}/> Remover áudio</button></div>}
  {error&&<p role="alert" className="rounded-lg bg-red-50 p-2 text-xs">{error}</p>}
 </section>;
}
