import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ProfessionalAreaSwitcher } from "@/components/professional-area-switcher";

export default async function PrivateTeacherHome() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const [{ data: profile }, { data: access }] = await Promise.all([
    supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle(),
    supabase.from("private_teacher_profiles").select("is_enabled").eq("profile_id", user.id).maybeSingle()
  ]);
  if (access?.is_enabled !== true) redirect("/profissional");

  return <main className="min-h-screen bg-[#f5f6f1] text-[#20382d]">
    <header className="border-b border-[#e1e7df] bg-white px-6 py-5">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4">
        <Link href="/" className="text-sm font-semibold text-[#174638]">Redações S.A. · Área profissional</Link>
        <ProfessionalAreaSwitcher current="aulas" />
        <span className="text-sm text-[#68756d]">{profile?.full_name || "Professor"}</span>
      </div>
    </header>
    <div className="mx-auto max-w-5xl px-6 py-12">
      <p className="text-xs font-semibold uppercase tracking-[.2em] text-[#668173]">Ambiente de aulas particulares</p>
      <h1 className="mt-2 text-3xl font-semibold text-[#173f33]">Olá, {(profile?.full_name || "professor").split(" ")[0]}.</h1>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-[#68756d]">Seu acesso como professor está habilitado. Estamos preparando a central de solicitações, convites, disponibilidade, aulas confirmadas e remuneração.</p>
      <section className="mt-8 rounded-2xl border border-[#dce5dc] bg-white p-6">
        <h2 className="text-lg font-semibold text-[#174638]">Configuração inicial</h2>
        <p className="mt-2 text-sm text-[#68756d]">As próximas etapas serão cadastrar suas especialidades, modalidades de atendimento e disponibilidade. Nenhuma aula ou cobrança será criada até que o fluxo de contratação esteja concluído.</p>
      </section>
      <Link href="/profissional" className="mt-6 inline-flex text-sm font-semibold text-[#26745a]">← Voltar aos ambientes profissionais</Link>
    </div>
  </main>;
}
