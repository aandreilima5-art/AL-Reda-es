"use client";
import {useState,type FormEvent} from "react";
import Link from "next/link";
import {ArrowRight,Eye,EyeOff,LockKeyhole,LogOut} from "lucide-react";
import {createSupabaseBrowserClient} from "@/lib/supabase/client";
import {signupErrorMessage} from "@/lib/auth/confirmation";
import ResendConfirmation from "@/components/resend-confirmation";
import {partnerEntryMembership} from "@/lib/partnerships/entry-model";

const button="rsa-action flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--rsa-action)] px-5 py-3.5 text-sm font-bold text-[var(--rsa-action-text)] transition hover:brightness-95 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#167f68]";
const field="w-full rounded-xl border border-[var(--rsa-line)] bg-[var(--rsa-surface)] px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-[#16856b]";
export default function EntryLogin({institutionId,cta,session}:{institutionId:string;cta:string;session:"none"|"member"|"other"}){
 const [email,setEmail]=useState(""),[password,setPassword]=useState(""),[visible,setVisible]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(""),[needsConfirmation,setNeedsConfirmation]=useState(false);
 async function enter(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(busy)return;setBusy(true);setError("");setNeedsConfirmation(false);
  const supabase=createSupabaseBrowserClient();
  try{
   const {error:authError}=await supabase.auth.signInWithPassword({email:email.trim().toLowerCase(),password});
   if(authError){
    setNeedsConfirmation(authError.code==="email_not_confirmed"||/email not confirmed/i.test(authError.message));
    setError(signupErrorMessage(authError.code,authError.message)||"Não foi possível entrar. Confira seus dados.");return;
   }
   const {data:{user},error:userError}=await supabase.auth.getUser();
   if(userError||!user){await supabase.auth.signOut({scope:"local"});setError("Não foi possível confirmar sua sessão. Tente novamente.");return;}
   const {data:member,error:memberError}=await supabase.from("partner_members").select("institution_id,active").eq("user_id",user.id).maybeSingle();
   if(memberError||!partnerEntryMembership(member,institutionId)){
    const {error:logoutError}=await supabase.auth.signOut({scope:"local"});
    if(logoutError){window.location.reload();return;}
    setError(memberError?"Não foi possível verificar o vínculo. Tente novamente.":"Esta conta não possui acesso ativo a esta instituição. Verifique com a coordenação.");return;
   }
   window.location.replace("/parceria");
  }catch{setError("Não foi possível conectar. Tente novamente.");}
  finally{setBusy(false);}
 }
 async function switchAccount(){
  setBusy(true);setError("");
  try{const {error:e}=await createSupabaseBrowserClient().auth.signOut({scope:"local"});if(e)throw e;window.location.reload();}
  catch{setError("Não foi possível trocar de conta. Tente novamente.");setBusy(false);}
 }
 return <div className="w-full max-w-md">
  <div className="mb-5 inline-flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--rsa-accent-soft)] text-[var(--rsa-link)]"><LockKeyhole size={22}/></div>
  <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">Acesse seu ambiente</h2>
  <p className="mt-2 text-sm leading-6 opacity-70">{session==="none"?"Entre com a conta vinculada à instituição.":session==="member"?"Sua conta já está conectada a esta parceria.":"Você está conectado com uma conta que não pertence a esta parceria ou está sem acesso ativo."}</p>
  {session==="member"?<Link href="/parceria" className={button+" mt-7"}>{cta}<ArrowRight size={17}/></Link>:session==="other"?<button type="button" disabled={busy} onClick={switchAccount} className={button+" mt-7"}><LogOut size={16}/>{busy?"Trocando...":"Trocar de conta"}</button>:<form className="mt-7 space-y-4" onSubmit={enter}>
   <label className="block text-sm font-semibold">E-mail<input className={field+" mt-2"} type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="Seu e-mail cadastrado"/></label>
   <label className="block text-sm font-semibold">Senha<span className="relative mt-2 block"><input className={field+" pr-12"} type={visible?"text":"password"} autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)} placeholder="Sua senha"/><button type="button" aria-label={visible?"Ocultar senha":"Mostrar senha"} onClick={()=>setVisible(v=>!v)} className="absolute inset-y-0 right-0 flex items-center px-4 opacity-70">{visible?<EyeOff size={18}/>:<Eye size={18}/>}</button></span></label>
   <Link href="/recuperar-senha" className="block text-right text-sm font-medium text-[var(--rsa-link)] hover:underline">Esqueci minha senha</Link>
   {needsConfirmation&&<ResendConfirmation email={email}/>}
   <button disabled={busy} type="submit" className={button}>{busy?"Entrando...":cta}<ArrowRight size={17}/></button>
  </form>}
  {error&&<p role="alert" className="mt-4 rounded-xl bg-red-100 p-3 text-sm text-red-900">{error}</p>}
  <div className="mt-7 border-t border-[var(--rsa-line)] pt-5 text-sm leading-6"><strong>Primeiro acesso?</strong><p className="mt-1 opacity-70">Solicite seu convite individual à coordenação da instituição. Use o link do convite para ativar sua conta.</p></div>
 </div>;
}
