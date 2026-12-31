"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import ResendConfirmation from "@/components/resend-confirmation";
import { confirmationCallback, safeAuthNext, signupErrorMessage } from "@/lib/auth/confirmation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export default function SignupPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [existingAccount, setExistingAccount] = useState(false);
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setMessage(""); setExistingAccount(false);
    const phoneDigits = phone.replace(/\D/g, "");
    if (phoneDigits.length < 10 || phoneDigits.length > 11) { setError("Informe um WhatsApp válido com DDD."); return; }
    if (password.length < 8) { setError("A senha precisa ter pelo menos 8 caracteres."); return; }
    if (password !== confirmation) { setError("As senhas não coincidem."); return; }
    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const requestedNext = new URLSearchParams(window.location.search).get("next");
      const safeNext = safeAuthNext(requestedNext);
      const { data, error: signupError } = await supabase.auth.signUp({
        email: email.trim().toLowerCase(), password,
        options: { data: { full_name: name.trim(), phone: phone.trim(), whatsapp: phone.trim() }, emailRedirectTo: confirmationCallback(window.location.origin,safeNext) }
      });
      if (signupError) {
        const duplicate = signupError.code === "user_already_exists" || /already registered|already exists|user already/i.test(signupError.message);
        if (duplicate) {
          setExistingAccount(true);
          setError("Este e-mail já está cadastrado. Entre na sua conta ou recupere sua senha; não é necessário criar outro cadastro.");
        } else {
          setError(signupErrorMessage(signupError.code,signupError.message)||signupError.message);
        }
        return;
      }
      // Supabase can intentionally return an empty identities array for an existing
      // confirmed email when email confirmations are enabled, without an error.
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        setExistingAccount(true);
        setError("Este e-mail já está cadastrado. Entre na sua conta ou recupere sua senha; não é necessário criar outro cadastro.");
        return;
      }
      if (data.session) { router.replace(safeNext); router.refresh(); }
      else setMessage("Conta criada! Confira seu e-mail para confirmar o cadastro antes de entrar.");
    } catch { setError("Não foi possível concluir o cadastro. Tente novamente."); }
    finally { setLoading(false); }
  }

  return <main className="flex min-h-screen items-center justify-center bg-[#f5f6f1] px-5 py-12"><section className="w-full max-w-md rounded-3xl border border-[#e1e7df] bg-white p-8 shadow-sm sm:p-10">
    <Link href="/" className="mb-8 inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#174638] text-lg font-semibold text-[#f3f1e9]">RSA</Link>
    <div data-rsa-page-title="cluster"><p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#668173]">Nova conta</p><h1 className="mt-2 text-3xl font-semibold text-[#173f33]">Crie seu acesso.</h1>
    <p className="mt-2 text-sm leading-6 text-[#68756d]">O cadastro cria apenas uma conta de acesso. Seu perfil de aluno e o acesso aos serviços serão liberados após a confirmação da primeira compra.</p></div>
    {message ? <div className="mt-6 space-y-4 rounded-xl border border-[#dce4dc] bg-[#f5f6f1] p-4"><p role="status" className="text-sm font-medium text-[#174638]">{message}</p><p className="break-all text-sm text-[#68756d]">{email}</p><ResendConfirmation email={email} initialCooldown={60}/><button type="button" className="block text-sm font-semibold text-[#477763] underline" onClick={()=>{setMessage("");setPassword("");setConfirmation("");}}>Corrigir e-mail</button><Link href="/login" className="block text-sm font-semibold text-[#477763] underline">Ir para o login</Link></div> : <form onSubmit={submit} className="mt-7 space-y-4">
      <label className="block text-sm font-medium text-[#34483d]">Nome completo<input required maxLength={120} value={name} onChange={e=>setName(e.target.value)} autoComplete="name" className="mt-2 w-full rounded-xl border border-[#dce4dc] px-4 py-3 text-sm" /></label>
      <label className="block text-sm font-medium text-[#34483d]">WhatsApp (com DDD)<input required type="tel" value={phone} onChange={e=>setPhone(e.target.value)} autoComplete="tel" inputMode="tel" maxLength={16} placeholder="(81) 99999-9999" pattern=".{10,16}" className="mt-2 w-full rounded-xl border border-[#dce4dc] px-4 py-3 text-sm" /><span className="mt-1 block text-xs font-normal text-[#68756d]">Usaremos esse número para entrar em contato sobre sua conta e os serviços contratados.</span></label>
      <label className="block text-sm font-medium text-[#34483d]">E-mail<input required type="email" value={email} onChange={e=>setEmail(e.target.value)} autoComplete="email" className="mt-2 w-full rounded-xl border border-[#dce4dc] px-4 py-3 text-sm" /></label>
      <label className="block text-sm font-medium text-[#34483d]">Senha<input required type="password" minLength={8} value={password} onChange={e=>setPassword(e.target.value)} autoComplete="new-password" className="mt-2 w-full rounded-xl border border-[#dce4dc] px-4 py-3 text-sm" /></label>
      <label className="block text-sm font-medium text-[#34483d]">Confirmar senha<input required type="password" minLength={8} value={confirmation} onChange={e=>setConfirmation(e.target.value)} autoComplete="new-password" className="mt-2 w-full rounded-xl border border-[#dce4dc] px-4 py-3 text-sm" /></label>
      {error ? <div role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700"><p>{error}</p>{existingAccount ? <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 font-semibold"><Link href="/login" className="underline underline-offset-2">Entrar na minha conta</Link><Link href="/recuperar-senha" className="underline underline-offset-2">Recuperar senha</Link></div> : null}</div> : null}
      <button disabled={loading} className="w-full rounded-xl bg-[#174638] px-4 py-3.5 text-sm font-semibold text-white disabled:opacity-60">{loading ? "Criando conta..." : "Criar conta"}</button>
    </form>}
    <p className="mt-6 text-center text-sm text-[#68756d]">Já possui conta? <Link href="/login" className="font-semibold text-[#477763] underline">Entrar</Link></p>
  </section></main>;
}
