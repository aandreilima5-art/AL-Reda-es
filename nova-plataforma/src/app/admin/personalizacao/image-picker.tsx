'use client';
import {useEffect,useState,useId} from 'react';
export default function ImagePicker({name,label,current,dark=false,reset=true}:{name:string;label:string;current?:string;dark?:boolean;reset?:boolean}){
 const id=useId();
 const [file,setFile]=useState<File|null>(null),[url,setUrl]=useState<string>();
 useEffect(()=>{if(!file){setUrl(undefined);return;}const next=URL.createObjectURL(file);setUrl(next);return()=>URL.revokeObjectURL(next);},[file]);
 return <div className="space-y-2"><label className="block text-sm font-semibold" htmlFor={id}>{label}</label><div className={'flex min-h-28 items-center justify-center rounded-xl border border-[var(--rsa-line)] p-3 '+(dark?'bg-[#0b2238]':'bg-[#f7f5f0]')}>{url||current?<img src={url||current} alt="Prévia" className="max-h-40 max-w-full object-contain"/>:<span className={dark?'text-white text-xs':'text-slate-600 text-xs'}>Sem imagem</span>}</div><input id={id} name={name} type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>setFile(e.target.files?.[0]||null)} className="block w-full text-xs file:mr-2 file:rounded-lg file:border-0 file:px-3 file:py-2"/>{reset&&<label className="flex items-center gap-2 text-xs"><input type="checkbox" name={'reset_'+name}/> Voltar ao padrão</label>}</div>;
}
