"use client";
import {BrandImage} from "./design-provider";
import Link from "next/link";
import {APPLICATION_BRANDS,type BrandKind} from "@/lib/application-brand";
import {usePlansBrand} from "./plans-brand-context";
export default function MarketingIdentity({active,generalHref="/mentoria"}:{active:BrandKind|"geral";generalHref?:string}){
 const selection=usePlansBrand()?.mode||active;
 const brand=selection==="redacao"?APPLICATION_BRANDS.redacao:APPLICATION_BRANDS.mentoria;
 const href=selection==="redacao"?"/":selection==="mentoria"?"/mentoria":generalHref;
 return <>
  <Link href={href} className="flex shrink-0 flex-col items-center justify-center gap-0.5 sm:flex-row sm:gap-3" aria-label={brand.name+" — início"} data-brand={brand.kind}>
   <BrandImage brand={brand.kind} alt="" className="h-8 w-8 rounded-full object-contain sm:h-10 sm:w-10"/>
   <span className="whitespace-nowrap text-[10px] font-bold tracking-tight sm:text-sm sm:tracking-wide">{brand.name}</span>
  </Link>
  <div className="rsa-brand-switch flex items-center gap-1 rounded-full border p-1">
   <Link href="/" data-active={selection==="redacao"} aria-current={selection==="redacao"?"true":undefined} className="rsa-brand-choice rounded-full px-3 py-2 text-xs font-semibold transition sm:px-4 sm:text-sm">Redação</Link>
   <Link href="/mentoria" data-active={selection==="mentoria"} aria-current={selection==="mentoria"?"true":undefined} className="rsa-brand-choice rounded-full px-3 py-2 text-xs font-semibold transition sm:px-4 sm:text-sm">Mentoria</Link>
  </div>
 </>;
}
export function PlansBrandName(){
 const mode=usePlansBrand()?.mode||"redacao";
 return <>{APPLICATION_BRANDS[mode].name}</>;
}
