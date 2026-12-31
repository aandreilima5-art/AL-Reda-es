"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export default function ResetPasswordPage() {
  const router=useRouter(); const [password,setPassword]=useState(""); const [confirmation,setConfirmation]=useState(""); const [error,setError]=useState(""); const [message,setMessage]=useState(""); const [loading,setLoading]=useState(false);
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();setError("");setMessage("");
    if(password.length<8){setError("A senha precisa ter pelo menos 8 caracteres.");return;}
    if(password!==confirmation){setError("As senhas não coincidem.");return;}
    setLoading(true);
    try{
      const supabase=createSupabaseBrowserClient();
      const {data:{user},error:sessionError}=await supabase.auth.getUser();
      if(sessionError||!user){setError("Link inválido ou expirado. Solicite uma nova recuperação.");return;}
      const {error}=await supabase.auth.updateUser({password});
      if(error){setError("Não foi possível alterar a senha. Solicite um novo link.");return;}
      setMessage("Senha atualizada. Você já pode entrar com a nova senha.");
      window.setTimeout(()=>{router.replace("/login");router.refresh();},1200);
    }catch{setError("Não foi possível concluir a alteração.");}
    finally{setLoading(false);}
  }
  return <main className="flex min-h-screen items-center justify-center bg-[#f5f6f1] px-5 py-12"><section className="w-full max-w-md rounded-3xl border border-[#e1e7df] bg-white p-8 shadow-sm">
    <Link href="/login" className="text-sm font-semibold text-[#477763]">← Login</Link><div data-rsa-page-title="cluster"><h1 className="mt-7 text-2xl font-semibold text-[#173f33]">Criar nova senha</h1></div>
    <form onSubmit={submit} className="mt-6 space-y-4">
      <label className="block text-sm font-medium text-[#34483d]">Nova senha<input type="password" required minLength={8} autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)} className="mt-2 w-full rounded-xl border border-[#dce4dc] px-4 py-3 text-sm"/></label>
      <label className="block text-sm font-medium text-[#34483d]">Confirmar nova senha<input type="password" required minLength={8} autoComplete="new-password" value={confirmation} onChange={e=>setConfirmation(e.target.value)} className="mt-2 w-full rounded-xl border border-[#dce4dc] px-4 py-3 text-sm"/></label>
      {error?<p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>:null}{message?<p role="status" className="rounded-xl bg-green-50 p-3 text-sm text-green-800">{message}</p>:null}
      <button disabled={loading} className="w-full rounded-xl bg-[#174638] px-4 py-3 text-sm font-semibold text-white disabled:opacity-60">{loading?"Salvando...":"Salvar nova senha"}</button>
    </form>
  </section></main>;
}
