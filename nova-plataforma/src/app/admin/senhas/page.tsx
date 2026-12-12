"use server";

import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";

async function requireAdmin() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (profile?.role !== "admin") redirect("/");
}

export async function resetStudentPassword(formData: FormData) {
  await requireAdmin();

  const email = String(formData.get("email") || "").trim().toLowerCase();
  const password = String(formData.get("password") || "");
  if (!email || !email.includes("@")) redirect("/admin/senhas?status=invalid_email");
  if (password.length < 8) redirect("/admin/senhas?status=weak_password");

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRoleKey) redirect("/admin/senhas?status=missing_config");

  const adminClient = createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false }
  });

  let targetUser: { id: string } | null = null;
  for (let page = 1; page <= 100; page++) {
    const { data, error } = await adminClient.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) redirect("/admin/senhas?status=lookup_error");
    const match = data.users.find((candidate) => candidate.email?.toLowerCase() === email);
    if (match) { targetUser = { id: match.id }; break; }
    if (data.users.length < 1000) break;
  }

  if (!targetUser) redirect("/admin/senhas?status=user_not_found");

  const { error } = await adminClient.auth.admin.updateUserById(targetUser.id, { password });
  if (error) redirect("/admin/senhas?status=update_error");
  redirect("/admin/senhas?status=success");
}

export default async function AdminPasswordPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  await requireAdmin();
  const { status } = await searchParams;
  const messages: Record<string, string> = {
    success: "Senha atualizada. Avise o aluno por um canal privado e recomende que ele escolha outra senha após entrar.",
    invalid_email: "Informe um e-mail válido.",
    weak_password: "A nova senha precisa ter pelo menos 8 caracteres.",
    missing_config: "Falta configurar SUPABASE_SERVICE_ROLE_KEY nas variáveis de ambiente da Vercel.",
    lookup_error: "Não foi possível localizar a conta no Supabase. Tente novamente.",
    user_not_found: "Não encontramos uma conta com esse e-mail.",
    update_error: "O Supabase não conseguiu atualizar a senha. Confira a configuração e tente novamente."
  };

  return (
    <main className="min-h-screen bg-[#f5f6f1] text-[#20382d]">
      <header className="border-b border-[#e1e7df] bg-white">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-6 py-5">
          <Link href="/admin" className="text-sm font-semibold text-[#174638]">AM · Painel administrativo</Link>
          <Link href="/admin" className="text-sm text-[#547365]">Voltar ao painel</Link>
        </div>
      </header>
      <div className="mx-auto max-w-2xl px-6 py-12">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#668173]">Acesso administrativo</p>
        <h1 className="mt-2 text-3xl font-semibold text-[#173f33]">Redefinir senha de aluno</h1>
        <p className="mt-3 text-sm leading-6 text-[#68756d]">Use esta ferramenta quando o aluno não conseguir acessar a conta ou não receber o e-mail de recuperação. A alteração é imediata.</p>
        {status && messages[status] && (
          <p role="status" className={`mt-6 rounded-xl border p-4 text-sm ${status === "success" ? "border-green-200 bg-green-50 text-green-800" : "border-amber-200 bg-amber-50 text-amber-900"}`}>{messages[status]}</p>
        )}
        <form action={resetStudentPassword} className="mt-8 space-y-5 rounded-2xl border border-[#e1e7df] bg-white p-6">
          <div>
            <label htmlFor="email" className="mb-2 block text-sm font-medium text-[#315343]">E-mail cadastrado do aluno</label>
            <input id="email" name="email" type="email" required autoComplete="off" className="w-full rounded-xl border border-[#d8e1d8] px-4 py-3 text-sm outline-none focus:border-[#477763]" placeholder="aluno@exemplo.com" />
          </div>
          <div>
            <label htmlFor="password" className="mb-2 block text-sm font-medium text-[#315343]">Nova senha</label>
            <input id="password" name="password" type="password" required minLength={8} autoComplete="new-password" className="w-full rounded-xl border border-[#d8e1d8] px-4 py-3 text-sm outline-none focus:border-[#477763]" placeholder="Mínimo de 8 caracteres" />
          </div>
          <button type="submit" className="w-full rounded-xl bg-[#174638] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#245b48]">Atualizar senha</button>
        </form>
        <p className="mt-5 text-xs leading-5 text-[#7a887f]">Segurança: a senha é alterada somente após validar que sua sessão pertence a um administrador. A chave administrativa do Supabase é usada exclusivamente no servidor e nunca é enviada ao navegador. Não envie a senha em grupos ou canais públicos.</p>
      </div>
    </main>
  );
}
