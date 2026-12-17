import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { setTeacherAccess } from "./actions";

export default async function TeacherAccessAdminPage({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  const params = await searchParams;
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: admin } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (admin?.role !== "admin") redirect("/");

  const [{ data: profiles, error }, { data: teachers }] = await Promise.all([
    supabase.from("profiles").select("id,full_name,role").order("full_name", { ascending: true }),
    supabase.from("private_teacher_profiles").select("profile_id,is_enabled,bio,specialties")
  ]);
  const access = new Map((teachers || []).map((item) => [item.profile_id, item]));
  return <main className="min-h-screen bg-[#f5f6f1] px-5 py-10 text-[#20382d]">
    <div className="mx-auto max-w-5xl">
      <Link href="/admin" className="text-sm font-semibold text-[#26745a]">← Administração</Link>
      <p className="mt-7 text-xs font-bold uppercase tracking-[.2em] text-[#668173]">Gestão de permissões</p>
      <h1 className="mt-2 text-3xl font-semibold text-[#173f33]">Acesso de professores</h1>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-[#68756d]">Habilite a função de professor para qualquer conta existente. Isso não remove nem altera as outras funções da pessoa.</p>
      {params.saved ? <p className="mt-5 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">Permissão atualizada.</p> : null}
      {params.error ? <p className="mt-5 rounded-xl bg-red-50 p-3 text-sm text-red-800">Não foi possível atualizar a permissão. Confira se a migration de acessos profissionais foi aplicada.</p> : null}
      {error ? <p className="mt-5 rounded-xl bg-red-50 p-3 text-sm text-red-800">Erro ao carregar contas: {error.message}</p> : null}
      <section className="mt-6 overflow-hidden rounded-2xl border border-[#dce5dc] bg-white">
        <div className="border-b border-[#e8eee7] px-5 py-4"><h2 className="font-semibold text-[#174638]">Contas cadastradas</h2><p className="mt-1 text-xs text-[#68756d]">A mesma conta pode acumular Redação, Mentoria e Aulas.</p></div>
        <div className="divide-y divide-[#edf0eb]">
          {(profiles || []).map((profile) => {
            const teacher = access.get(profile.id);
            const enabled = teacher?.is_enabled === true;
            return <div key={profile.id} className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
              <div><p className="font-semibold text-[#174638]">{profile.full_name || "Conta sem nome cadastrado"}</p><p className="mt-1 text-xs text-[#7b887f]">Perfil-base: {profile.role} · {profile.id}</p></div>
              <div className="flex items-center gap-3">
                <span className={enabled ? "rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800" : "rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600"}>{enabled ? "Professor habilitado" : "Sem acesso"}</span>
                <form action={setTeacherAccess}>
                  <input type="hidden" name="profile_id" value={profile.id}/>
                  <input type="hidden" name="enabled" value={enabled ? "false" : "true"}/>
                  <button className={enabled ? "rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-700" : "rounded-lg bg-[#174638] px-3 py-2 text-xs font-semibold text-white"}>{enabled ? "Desabilitar" : "Habilitar professor"}</button>
                </form>
              </div>
            </div>;
          })}
          {!profiles?.length && !error ? <p className="p-6 text-sm text-[#68756d]">Nenhuma conta encontrada.</p> : null}
        </div>
      </section>
    </div>
  </main>;
}
