import type { Metadata } from "next";
import Link from "next/link";
import { MailCheck } from "lucide-react";
import { confirmationNext, validConfirmationHash } from "@/lib/auth/confirmation";
import { confirmSignupEmail } from "./actions";

export const metadata:Metadata={title:"Confirmar e-mail | Redações S.A.",referrer:"no-referrer",robots:{index:false,follow:false}};
export const dynamic="force-dynamic";

export default async function ConfirmEmailPage({searchParams}:{searchParams:Promise<{token_hash?:string|string[];redirect_to?:string|string[]}>}){
  const params=await searchParams;
  const hash=typeof params.token_hash==="string"?params.token_hash:"";
  const next=confirmationNext(typeof params.redirect_to==="string"?params.redirect_to:undefined);
  const valid=validConfirmationHash(hash);
  return <main className="flex min-h-screen items-center justify-center bg-[#f5f6f1] px-5 py-10">
    <section className="w-full max-w-md rounded-3xl border border-[#dce4dc] bg-white p-8 shadow-sm sm:p-10">
      <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-[#eef4ee] text-[#174638]"><MailCheck size={25}/></div>
      <div data-rsa-page-title="cluster"><h1 className="mt-5 text-2xl font-bold text-[#174638]">{valid?"Confirme seu e-mail":"Link inválido"}</h1>
      <p className="mt-2 text-sm leading-relaxed text-[#68756d]">{valid?"Clique no botão abaixo para confirmar que este endereço é seu e finalizar o cadastro.":"O link está incompleto ou expirou. Entre com seu e-mail para solicitar uma nova confirmação."}</p></div>
      {valid?<form action={confirmSignupEmail} className="mt-6"><input type="hidden" name="token_hash" value={hash}/><input type="hidden" name="next" value={next}/><button className="w-full rounded-xl bg-[#174638] px-4 py-3.5 text-sm font-semibold text-white">Confirmar meu e-mail</button></form>:<Link href={"/login?error=link_invalido&next="+encodeURIComponent(next)} className="mt-6 block rounded-xl bg-[#174638] px-4 py-3.5 text-center text-sm font-semibold text-white">Solicitar novo link</Link>}
      <Link href="/login" className="mt-4 block text-center text-sm font-medium text-[#477763]">Voltar para o login</Link>
    </section>
  </main>;
}
