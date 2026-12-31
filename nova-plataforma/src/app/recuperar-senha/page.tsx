"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export default function ForgotPasswordPage() {
  const [email,setEmail]=useState(""); const [error,setError]=useState(""); const [message,setMessage]=useState(""); const [loading,setLoading]=useState(false);
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();setError("");setMessage("");setLoading(true);
    try {
      const supabase=createSupabaseBrowserClient();
      const {error}=await supabase.auth.resetPasswordForEmail(email.trim(),{redirectTo:`${window.location.origin}/auth/callback?next=/redefinir-senha`});
      if(error) setError("Não foi possível enviar o e-mail. Confira o endereço e tente novamente.");
      else setMessage("Se houver uma conta vinculada a esse endereço, você receberá um link para redefinir a senha.");
    } catch {setError("Não foi possível conectar. Tente novamente.");}
    finally {setLoading(false);}
  }
  return <main className="flex min-h-screen items-center justify-center bg-[#f5f6f1] px-5 py-12"><section className="w-full max-w-md rounded-3xl border border-[#e1e7df] bg-white p-8 shadow-sm">
    <Link href="/login" className="text-sm font-semibold text-[#477763]">← Voltar ao login</Link><div data-rsa-page-title="cluster"><h1 className="mt-7 text-2xl font-semibold text-[#173f33]">Recuperar senha</h1><p className="mt-2 text-sm leading-6 text-[#68756d]">Informe seu e-mail para receber as instruções de redefinição.</p></div>
    <form onSubmit={submit} className="mt-6 space-y-4"><label className="block text-sm font-medium text-[#34483d]">E-mail<input type="email" required value={email} onChange={e=>setEmail(e.target.value)} autoComplete="email" className="mt-2 w-full rounded-xl border border-[#dce4dc] px-4 py-3 text-sm"/></label>
      {error?<p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>:null}{message?<p role="status" className="rounded-xl bg-green-50 p-3 text-sm text-green-800">{message}</p>:null}
      <button disabled={loading} className="w-full rounded-xl bg-[#174638] px-4 py-3 text-sm font-semibold text-white disabled:opacity-60">{loading?"Enviando...":"Enviar link de recuperação"}</button>
    </form>
  </section></main>;
}
