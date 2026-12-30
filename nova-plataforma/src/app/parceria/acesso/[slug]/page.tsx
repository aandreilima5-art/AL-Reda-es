import type {Metadata} from "next";
import {notFound} from "next/navigation";
import {School,GraduationCap} from "lucide-react";
import {BrandImage} from "@/components/design-provider";
import {getRequestUser} from "@/lib/supabase/server";
import {getPartnerMember} from "@/lib/partnerships/server";
import {getPublicPartnerEntry} from "@/lib/partnerships/entry";
import {partnerEntryMembership} from "@/lib/partnerships/entry-model";
import EntryLogin from "./entry-login";
export const dynamic="force-dynamic";
export const metadata:Metadata={title:"Acesso institucional | Redações S.A.",description:"Acesse o ambiente exclusivo da sua instituição parceira.",robots:{index:false,follow:false}};
export default async function PartnerEntry({params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;
 const partner=await getPublicPartnerEntry(slug);if(!partner)notFound();
 const user=await getRequestUser();const member=user?await getPartnerMember(user.id):null;
 const session=!user?"none":partnerEntryMembership(member,partner.id)?"member":"other";
 const accent=/^#[0-9a-f]{6}$/i.test(partner.accent)?partner.accent:"#174638";
 const InstitutionIcon=partner.kind==="mentorship"?GraduationCap:School;
 return <main className="min-h-screen bg-[var(--rsa-surface)] text-[var(--rsa-text)]">
  <div style={{backgroundColor:accent}} className="h-1.5"/>
  <div className="mx-auto flex min-h-[calc(100vh-6px)] max-w-[1440px] flex-col px-5 py-7 sm:px-9 lg:px-14">
   <header className="flex flex-wrap items-center gap-x-5 gap-y-3 border-b border-[var(--rsa-line)] pb-6">
    <div className="flex items-center gap-3"><BrandImage brand="redacao" alt="" className="h-12 w-12 object-contain sm:h-14 sm:w-14"/><span className="text-lg font-extrabold tracking-tight">Redações S.A.</span></div>
    <span aria-hidden className="text-xl font-light opacity-40">×</span>
    <div className="flex min-w-0 items-center gap-3">
     {partner.logo_url?<img src={partner.logo_url} alt="" referrerPolicy="no-referrer" className="h-12 w-auto max-w-[128px] object-contain sm:h-14"/>:<span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[var(--rsa-line)]"><InstitutionIcon size={24}/></span>}
     <span className="max-w-[260px] break-words text-sm font-semibold leading-snug sm:text-base">{partner.name}</span>
    </div>
   </header>
   <div className="grid flex-1 items-center gap-8 py-8 lg:grid-cols-[1.1fr_0.9fr] lg:gap-16 lg:py-12">
    <section className="relative flex min-h-[320px] flex-col justify-end overflow-hidden rounded-[28px] bg-[#0b2938] p-7 text-white sm:p-10 lg:min-h-[550px] lg:p-12">
     {partner.banner_url&&<img src={partner.banner_url} alt="" referrerPolicy="no-referrer" className="absolute inset-0 h-full w-full object-cover"/>}
     <div className="absolute inset-0" style={{background:partner.banner_url?"linear-gradient(180deg,rgba(8,27,39,.18),rgba(8,27,39,.94) 80%)":"radial-gradient(ellipse at 85% 10%,#245864 0%,transparent 65%),linear-gradient(135deg,#153945,#0b2938 75%)"}}/>
     <div className="relative z-10 max-w-xl">
      <p className="mb-5 flex items-center gap-2 text-sm font-medium text-white/85"><span className="h-1 w-8 rounded-full" style={{backgroundColor:accent}}/>Parceria educacional</p>
      <h1 className="break-words text-3xl font-bold leading-tight tracking-tight sm:text-4xl xl:text-5xl">{partner.title||"Sua evolução começa aqui."}</h1>
      <p className="mt-5 whitespace-pre-line break-words text-base leading-7 text-white/85 sm:text-lg">{partner.description||"Um ambiente exclusivo para acompanhar suas atividades de redação, com os recursos da sua instituição e da Redações S.A."}</p>
     </div>
    </section>
    <section className="flex justify-center py-4 lg:py-10"><EntryLogin institutionId={partner.id} cta={partner.cta||"Entrar no portal"} session={session}/></section>
   </div>
   <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--rsa-line)] pt-5 text-xs opacity-70"><span>Redações S.A. · {partner.name}</span><span>Acesso exclusivo aos membros da parceria</span></footer>
  </div>
 </main>;
}
