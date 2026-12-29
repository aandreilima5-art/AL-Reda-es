"use client";
import {Suspense} from "react";
import {BrandImage} from "./design-provider";
import Link from "next/link";
import {useSearchParams} from "next/navigation";
import {applicationBrand,type ApplicationBrand} from "@/lib/application-brand";

type Props={pathname:string;href:string;roleLabel:string;rail?:boolean;mobile?:boolean;onNavigate:()=>void};
function BrandAnchor({brand,href,roleLabel,rail,mobile,onNavigate}:Props&{brand:ApplicationBrand}){
 return <Link href={href} prefetch={false} className={mobile?"rsa-mobile-brand":"rsa-nav-brand"} data-brand={brand.kind} aria-label={brand.name+" — início da sua área"} onClick={onNavigate}>
  <BrandImage brand={brand.kind} alt="" width={mobile?25:35} height={mobile?25:35}/>
  {mobile?brand.name:!rail&&<span className="rsa-nav-brand-text"><strong>{brand.name}</strong><span>{roleLabel}</span></span>}
 </Link>;
}
function RecordBrand(props:Props){
 const service=useSearchParams().get("service");
 return <BrandAnchor {...props} brand={applicationBrand(props.pathname,props.href,service)}/>;
}
export default function WorkspaceBrand(props:Props){
 const fallback=<BrandAnchor {...props} brand={applicationBrand(props.pathname,props.href)}/>;
 // Shared records can contain writing-specific service registrations, even
 // when they were opened from the administrative workspace.
 if(props.pathname.startsWith("/profissional/aluno/"))return <Suspense fallback={fallback}><RecordBrand {...props}/></Suspense>;
 return fallback;
}
