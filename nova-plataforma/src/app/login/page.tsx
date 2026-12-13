"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [testimonials, setTestimonials] = useState<any[]>([]);

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    supabase.from("student_testimonials").select("id, student_name, course_name, feedback, score_label, photo_path").eq("is_published", true).eq("show_login", true).order("sort_order").order("created_at", { ascending: false }).limit(3).then(({ data }) => {
      if (data) setTestimonials(data.map((item) => ({ ...item, photo_url: item.photo_path ? supabase.storage.from("student-testimonials").getPublicUrl(item.photo_path).data.publicUrl : null })));
    });
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (signInError) { setError("Não foi possível entrar. Confira seu e-mail e sua senha."); return; }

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

      const destinations: Record<string, string> = { admin: "/admin", instructor: "/instructor", student: "/student", corrector: "/corrector", mentor: "/mentor" };
      router.replace(destinations[profile.role] || "/");
      router.refresh();
    } catch (caughtError) {
      console.error("[LOGIN] Erro inesperado durante a autenticação:", caughtError);
      setError("Não foi possível conectar. Tente novamente em instantes.");
    } finally { setLoading(false); }
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#f5f6f1] px-5 py-12">
      <section className="w-full max-w-md rounded-3xl border border-[#e1e7df] bg-white p-8 shadow-sm sm:p-10">
        <Link href="/" className="mb-9 inline-flex">
          <img src="/logo-redacoes.svg" alt="Redações S.A." className="h-14 w-14 rounded-full object-contain" />
        </Link>
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#668173]">Área de acesso</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#173f33]">Bem-vindo de volta.</h1>
        <p className="mt-2 text-sm leading-6 text-[#68756d]">Entre com os dados da sua conta para acessar a plataforma.</p>
        <form onSubmit={handleSubmit} className="mt-8 space-y-5">
          <div>
            <label htmlFor="email" className="mb-2 block text-sm font-medium text-[#34483d]">E-mail</label>
            <input id="email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} className="w-full rounded-xl border border-[#dce4dc] bg-white px-4 py-3 text-sm text-[#20382d] outline-none transition focus:border-[#477763] focus:ring-2 focus:ring-[#477763]/15" placeholder="seuemail@exemplo.com" />
          </div>
          <div>
            <label htmlFor="password" className="mb-2 block text-sm font-medium text-[#34483d]">Senha</label>
            <input id="password" type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} className="w-full rounded-xl border border-[#dce4dc] bg-white px-4 py-3 text-sm text-[#20382d] outline-none transition focus:border-[#477763] focus:ring-2 focus:ring-[#477763]/15" placeholder="Sua senha" />
          </div>
          {error ? <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p> : null}
          <button type="submit" disabled={loading} className="w-full rounded-xl bg-[#174638] px-4 py-3.5 text-sm font-semibold text-white transition hover:bg-[#205b49] disabled:cursor-not-allowed disabled:opacity-60">
            {loading ? "Entrando..." : "Entrar na plataforma"}
          </button>
        </form>
        <div className="mt-5 flex flex-col gap-3 text-center text-sm">
          <Link href="/recuperar-senha" className="font-medium text-[#477763] underline">Esqueci minha senha</Link>
          <p className="text-[#68756d]">Ainda não tem conta? <Link href="/cadastro" className="font-semibold text-[#477763] underline">Cadastre-se como aluno</Link></p>
        </div>
      </section>
      {testimonials.length ? <section className="mt-10 w-full max-w-5xl"><p className="text-center text-xs font-bold uppercase tracking-[.2em] text-[#668173]">Experiências de alunos</p><h2 className="mt-2 text-center text-2xl font-semibold text-[#173f33]">Quem confia, recomenda.</h2><div className="mt-5 grid gap-4 md:grid-cols-3">{testimonials.map((item) => <article key={item.id} className="rounded-2xl border border-[#e1e7df] bg-white p-5 shadow-sm"><div className="flex items-center gap-3">{item.photo_url ? <img src={item.photo_url} alt={item.student_name} className="h-12 w-12 rounded-full object-cover"/> : null}<div><h3 className="text-sm font-semibold text-[#174638]">{item.student_name}</h3><p className="text-xs text-[#68756d]">{item.course_name || "Aluno"}</p>{item.score_label ? <p className="mt-1 text-xs font-bold text-[#8b62bd]">{item.score_label}</p> : null}</div></div><p className="mt-4 text-sm leading-6 text-[#53645a]">“{item.feedback}”</p></article>)}</div></section> : null}
    </main>
  );
}
