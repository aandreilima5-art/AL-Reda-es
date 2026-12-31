"use client";
import {BrandImage} from "@/components/design-provider";


import {APPLICATION_BRANDS} from "@/lib/application-brand";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import ResendConfirmation from "@/components/resend-confirmation";
import { signupErrorMessage } from "@/lib/auth/confirmation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Testimonial = {
  id: string;
  student_name: string;
  course_name: string | null;
  feedback: string;
  score_label: string | null;
  photo_path: string | null;
  photo_url: string | null;
};

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [needsConfirmation,setNeedsConfirmation]=useState(false);
  const [loading, setLoading] = useState(false);
  const [testimonials, setTestimonials] = useState<Testimonial[]>([]);
  const [activeSlide, setActiveSlide] = useState(0);

  useEffect(() => {
    const linkError=new URLSearchParams(window.location.search).get("error");
    if(linkError==="link_invalido"){setError("O link de confirmação é inválido ou expirou. Informe seu e-mail e solicite um novo link.");setNeedsConfirmation(true);}
    if(linkError==="link_recuperacao_invalido")setError("O link de recuperação de senha é inválido ou expirou. Use Esqueci minha senha para solicitar outro.");
    const supabase = createSupabaseBrowserClient();
    let mounted = true;
    supabase.from("student_testimonials")
      .select("id, student_name, course_name, feedback, score_label, photo_path")
      .eq("is_published", true)
      .eq("show_login", true)
      .order("sort_order")
      .order("created_at", { ascending: false })
      .limit(8)
      .then(({ data }) => {
        if (!mounted || !data) return;
        const items = data.map((item) => ({
          ...item,
          photo_url: item.photo_path
            ? supabase.storage.from("student-testimonials").getPublicUrl(item.photo_path).data.publicUrl
            : null,
        }));
        setTestimonials(items);
      });
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (testimonials.length < 2) return;
    const timer = window.setInterval(() => {
      setActiveSlide((current) => (current + 1) % testimonials.length);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [testimonials.length]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNeedsConfirmation(false);
    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });
      if (signInError) {
        if(signInError.code==="email_not_confirmed"||/email not confirmed/i.test(signInError.message)) setNeedsConfirmation(true);
        setError(signupErrorMessage(signInError.code,signInError.message)||( /email not confirmed/i.test(signInError.message) ? "Confirme seu e-mail antes de entrar." : "Não foi possível entrar. Confira seu e-mail e sua senha."));
        return;
      }

      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError || !user) {
        console.error("[LOGIN] Falha ao recuperar usuário autenticado:", {
          message: userError?.message,
          status: userError?.status,
        });
        await supabase.auth.signOut();
        setError("Não foi possível confirmar a sessão desta conta. Tente entrar novamente.");
        return;
      }

      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", user.id)
        .single();

      if (profileError || !profile) {
        console.error("[LOGIN] Falha ao consultar perfil:", {
          code: profileError?.code,
          message: profileError?.message,
          details: profileError?.details,
          hint: profileError?.hint,
          profileFound: Boolean(profile),
        });
        await supabase.auth.signOut();
        setError("Não foi possível identificar o perfil desta conta. Contate o administrador.");
        return;
      }

      const [{ data: correctorAccess }, { data: teacherAccess }, { data: monitorAccess }] = await Promise.all([
        supabase.from("corrector_profiles").select("is_enabled").eq("profile_id", user.id).maybeSingle(),
        supabase.from("private_teacher_profiles").select("is_enabled").eq("profile_id", user.id).maybeSingle(),
        supabase.from("interactive_monitor_profiles").select("is_enabled").eq("profile_id", user.id).maybeSingle(),
      ]);

      const partner=await supabase.from("partner_members").select("user_id").eq("user_id",user.id).maybeSingle();
      if(partner.data){router.replace("/parceria");router.refresh();return;}
      const requestedNext = new URLSearchParams(window.location.search).get("next");
      const safeNext = requestedNext && requestedNext.startsWith("/") && !requestedNext.startsWith("//") && !requestedNext.includes("\\") ? requestedNext : null;
      const hasProfessionalArea = profile.role === "mentor"
        || correctorAccess?.is_enabled === true
        || teacherAccess?.is_enabled === true
        || monitorAccess?.is_enabled === true;
      const destinations: Record<string, string> = {
        admin: "/admin",
        instructor: "/instructor",
        student: "/student",
        corrector: "/profissional",
        mentor: "/profissional",
        account: "/planos",
      };
      router.replace(safeNext || (profile.role === "admin" ? "/admin" : hasProfessionalArea ? "/profissional" : destinations[profile.role] || "/"));
      router.refresh();
    } catch (caughtError) {
      console.error("[LOGIN] Erro inesperado durante a autenticação:", caughtError);
      setError("Não foi possível conectar. Tente novamente em instantes.");
    } finally {
      setLoading(false);
    }
  }

  const currentTestimonial = testimonials.length
    ? testimonials[activeSlide % testimonials.length]
    : null;

  return (
    <main className="rsa-login-page min-h-screen bg-[#081b2d] text-white lg:grid lg:grid-cols-2">
      <section className="rsa-login-form-area relative flex min-h-screen items-center justify-center border-r px-5 py-12 sm:px-10">
        <div className="pointer-events-none absolute inset-0 opacity-[.08]" style={{ backgroundImage: "linear-gradient(rgba(255,255,255,.5) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.5) 1px,transparent 1px)", backgroundSize: "42px 42px" }} />
        <div className="relative z-10 w-full max-w-md">
          <Link href="/mentoria" className="mb-10 inline-flex items-center gap-3">
            <BrandImage brand="mentoria" alt={APPLICATION_BRANDS.mentoria.name} className="h-14 w-14 rounded-full object-contain" />
            <span className="text-lg font-bold tracking-tight text-white">Mentoria <span className="text-[#28d6a6]">S.A.</span></span>
          </Link>
          <div className="rsa-login-form rounded-3xl border p-8 shadow-2xl shadow-black/20 backdrop-blur-xl sm:p-10">
            <div data-rsa-page-title="cluster"><p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#42dcb5]">Área de acesso</p>
            <h1 className="mt-3 text-3xl font-semibold tracking-tight text-white">Bem-vindo de volta.</h1>
            <p className="mt-2 text-sm leading-6 text-slate-300">Entre com os dados da sua conta para acessar a plataforma.</p></div>
            <form onSubmit={handleSubmit} className="mt-8 space-y-5">
              <div>
                <label htmlFor="email" className="mb-2 block text-sm font-medium text-slate-200">E-mail</label>
                <input id="email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} className="w-full rounded-xl border border-white/10 bg-[#203d58] px-4 py-3.5 text-sm text-white outline-none transition placeholder:text-slate-400 focus:border-[#28d6a6] focus:ring-2 focus:ring-[#28d6a6]/15" placeholder="seuemail@exemplo.com" />
              </div>
              <div>
                <label htmlFor="password" className="mb-2 block text-sm font-medium text-slate-200">Senha</label>
                <input id="password" type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} className="w-full rounded-xl border border-white/10 bg-[#203d58] px-4 py-3.5 text-sm text-white outline-none transition placeholder:text-slate-400 focus:border-[#28d6a6] focus:ring-2 focus:ring-[#28d6a6]/15" placeholder="Sua senha" />
              </div>
              {error ? <p role="alert" className="rounded-xl border border-red-300/20 bg-red-500/10 px-4 py-3 text-sm text-red-200">{error}</p> : null}
              {needsConfirmation&&<ResendConfirmation email={email} dark/>}
              <button type="submit" disabled={loading} className="w-full rounded-xl bg-gradient-to-r from-[#20d6a0] to-[#14b995] px-4 py-3.5 text-sm font-bold text-[#062a2b] shadow-lg shadow-emerald-500/10 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60">
                {loading ? "Entrando..." : "Entrar na plataforma"}
              </button>
            </form>
            <div className="mt-6 flex flex-col gap-3 text-center text-sm">
              <Link href="/recuperar-senha" className="font-medium text-slate-300 underline underline-offset-4 hover:text-white">Esqueci minha senha</Link>
              <p className="text-slate-400">Ainda não tem conta? <Link href="/cadastro" className="font-semibold text-[#45dfb5] underline underline-offset-4">Crie sua conta</Link></p>
            </div>
          </div>
          <p className="mt-7 text-center text-xs text-slate-500">Sua evolução começa com uma boa redação.</p>
        </div>
      </section>

      <section className="rsa-login-photo relative hidden min-h-screen overflow-hidden bg-[#091a2b] lg:flex lg:items-center lg:justify-center">
        {currentTestimonial?.photo_url ? (
          <img key={currentTestimonial.id} src={currentTestimonial.photo_url} alt={currentTestimonial.student_name} className="absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-700" />
        ) : (
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_35%,rgba(39,216,169,.2),transparent_35%),linear-gradient(145deg,#142e49,#091a2b)]" />
        )}
        <div className="rsa-login-photo-shade absolute inset-0" />
        <div className="relative z-10 flex min-h-screen w-full max-w-2xl flex-col justify-end px-10 pb-16 pt-16 xl:px-16">
          <div className="rsa-photo-headline mb-auto rounded-xl p-5">
            <p className="text-xs font-bold uppercase tracking-[.28em] text-[#5be4bd]">Histórias que inspiram</p>
            <h2 className="mt-4 max-w-lg text-4xl font-bold leading-tight text-white xl:text-5xl">Cada conquista começa com uma oportunidade.</h2>
          </div>
          {currentTestimonial ? (
            <div className="rsa-testimonial-card max-w-xl rounded-2xl border p-6 shadow-2xl backdrop-blur-md">
              <div className="flex items-center gap-4">
                {currentTestimonial.photo_url ? <img src={currentTestimonial.photo_url} alt={currentTestimonial.student_name} className="h-14 w-14 rounded-full border-2 border-[#4ce0b8] object-cover" /> : null}
                <div>
                  <p className="rsa-testimonial-name font-bold text-white">{currentTestimonial.student_name}</p>
                  <p className="rsa-testimonial-meta text-sm text-slate-300">{currentTestimonial.course_name || "Aluno Redações S.A."}</p>
                  {currentTestimonial.score_label ? <p className="mt-1 text-sm font-bold text-[#5be4bd]">{currentTestimonial.score_label}</p> : null}
                </div>
              </div>
              <p className="rsa-testimonial-quote mt-5 text-base leading-7 text-white/90">“{currentTestimonial.feedback}”</p>
            </div>
          ) : (
            <div className="rsa-testimonial-card max-w-xl rounded-2xl border p-6 backdrop-blur-md">
              <p className="text-lg font-semibold text-white">A sua história pode estar aqui.</p>
              <p className="mt-2 text-sm text-slate-300">Em breve, compartilharemos conquistas e experiências dos nossos alunos.</p>
            </div>
          )}
          {testimonials.length > 1 ? (
            <div className="mt-6 flex items-center gap-2">
              {testimonials.map((item, index) => (
                <button key={item.id} type="button" aria-label={`Ver depoimento ${index + 1}`} onClick={() => setActiveSlide(index)} className={index === activeSlide ? "h-2.5 w-8 rounded-full bg-[#45dfb5] transition-all" : "h-2.5 w-2.5 rounded-full bg-white/45 transition-all hover:bg-white/80"} />
              ))}
              <span className="rsa-photo-controls ml-2 rounded-md px-2 py-1 text-xs text-white/60">Fotos e depoimentos de alunos</span>
            </div>
          ) : null}
        </div>
      </section>

      {currentTestimonial?.photo_url ? (
        <section className="rsa-login-photo relative flex min-h-[520px] flex-col justify-end overflow-hidden lg:hidden">
          <img src={currentTestimonial.photo_url} alt={currentTestimonial.student_name} className="absolute inset-0 h-full w-full object-cover" />
          <div className="rsa-login-photo-shade absolute inset-0" />
          <div className="rsa-testimonial-card relative z-10 m-4 rounded-xl border p-7">
            <p className="text-xs font-bold uppercase tracking-[.2em] text-[#5be4bd]">Experiências de alunos</p>
            <h2 className="mt-2 text-2xl font-bold text-white">{currentTestimonial.student_name}</h2>
            <p className="rsa-testimonial-quote mt-2 text-sm leading-6 text-white/90">“{currentTestimonial.feedback}”</p>
          </div>
        </section>
      ) : null}
    </main>
  );
}
