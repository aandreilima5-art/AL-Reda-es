"use client";

import {ChevronDown} from "lucide-react";
import {useRef,useState,type ReactNode} from "react";

type Props={title:ReactNode;description?:ReactNode;accessory?:ReactNode;children:ReactNode;initialOpen?:boolean;id?:string;className?:string;contentClassName?:string};

// Native details keeps the form fields mounted and scroll position stable.
export default function DisclosureSection({title,description,accessory,children,initialOpen=false,id,className="",contentClassName=""}:Props){
 const detail=useRef<HTMLDetailsElement>(null);
 const [open,setOpen]=useState(initialOpen);
 return <details id={id} ref={detail} open={open}
  onToggle={e=>{if(e.target===e.currentTarget)setOpen(e.currentTarget.open);}}
  onInvalidCapture={()=>{if(detail.current)detail.current.open=true;setOpen(true);}}
  className={"group/disclosure min-w-0 rounded-xl border border-[var(--rsa-line)] bg-[var(--rsa-surface)] "+className}>
  <summary className={"grid grid-cols-[minmax(0,1fr)_auto] cursor-pointer list-none items-center gap-x-3 gap-y-2 rounded-xl px-4 py-3.5 text-[var(--rsa-text)] transition-colors hover:bg-[var(--rsa-accent-soft)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--rsa-accent)] [&::-webkit-details-marker]:hidden "+(accessory?"sm:grid-cols-[minmax(0,1fr)_auto_auto]":"")}>
   <div className="min-w-0 col-start-1 row-start-1"><div className="font-semibold leading-snug text-[var(--rsa-text)]">{title}</div>{description&&<div className="mt-1 text-xs text-[var(--rsa-muted)]">{description}</div>}</div>
   {accessory&&<div className="col-span-2 row-start-2 min-w-0 sm:col-span-1 sm:col-start-2 sm:row-start-1">{accessory}</div>}
   <ChevronDown aria-hidden="true" size={18} className={"col-start-2 row-start-1 shrink-0 text-[var(--rsa-muted)] transition-transform group-open/disclosure:rotate-180 "+(accessory?"sm:col-start-3":"")}/>
  </summary>
  <div className={"border-t border-[var(--rsa-line)] px-4 py-4 "+contentClassName}>{children}</div>
 </details>;
}
