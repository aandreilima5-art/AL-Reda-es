import { getRequestRoleProfile } from "@/lib/workspace-context";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";
import { setTeacherAccess } from "./actions";

export default async function TeacherAccessAdminPage({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  const params = await searchParams;
  const supabase = await createSupabaseServerClient();
  const user=await getRequestUser();
  if (!user) redirect("/login");
  const admin=await getRequestRoleProfile(user.id);
  if (admin?.role !== "admin") redirect("/");

  const [{ data: profiles, error }, { data: teachers, error: teachersError }, { data: subjects, error: subjectsError }, { data: links, error: linksError }] = await Promise.all([
    supabase.from("profiles").select("id,full_name,role").order("full_name", { ascending: true }),
    supabase.from("private_teacher_profiles").select("profile_id,is_enabled,bio,specialties"),
    supabase.from("private_lesson_subjects").select("id,name,is_active").eq("is_active", true).order("display_order").order("name"),
    supabase.from("private_lesson_teacher_subjects").select("teacher_id,subject_id,is_active")
  ]);
  const access = new Map((teachers || []).map((item) => [item.profile_id, item]));
  const assigned = new Map<string, Set<string>>();
  for (const link of links || []) {
    if (!link.is_active) continue;
    const set = assigned.get(link.teacher_id) || new Set<string>();
    set.add(link.subject_id);
    assigned.set(link.teacher_id, set);
  }

  return <main className="min-h-screen bg-[#f5f6f1] px-5 py-10 text-[#20382d]">
    <div className="mx-auto max-w-5xl">
      <Link href="/admin" className="text-sm font-semibold text-[#26745a]">← Administração</Link>
      <div data-rsa-page-title="cluster"><p className="mt-7 text-xs font-bold uppercase tracking-[.2em] text-[#668173]">Gestão de permissões</p>
      <h1 className="mt-2 text-3xl font-semibold text-[#173f33]">Acesso de professores</h1>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-[#68756d]">Habilite a função de professor e selecione, nesta mesma tela, as disciplinas que cada pessoa poderá oferecer. As demais funções da conta são preservadas.</p></div>
      {params.saved === "1" ? <p className="mt-5 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">Acesso e disciplinas atualizados.</p> : null}
      {params.saved === "access_only" ? <p className="mt-5 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">Acesso de professor habilitado. O catálogo de disciplinas ainda precisa ser configurado; você pode fazer isso depois sem perder a habilitação.</p> : null}
      {params.error ? <p className="mt-5 rounded-xl bg-red-50 p-3 text-sm text-red-800">Não foi possível habilitar o professor. {params.error === "access" ? "A tabela de permissões de professor não está disponível ou houve uma falha de acesso no banco. Confira a migration 202612170001_multi_professional_areas.sql." : "Confira os dados e as migrations do banco e tente novamente."}</p> : null}
      {error ? <p className="mt-5 rounded-xl bg-red-50 p-3 text-sm text-red-700">Erro ao carregar contas: {error.message}</p> : null}
      {teachersError ? <p className="mt-5 rounded-xl bg-red-50 p-3 text-sm text-red-700">Erro ao carregar permissões: {teachersError.message}. Verifique a migration 202612170001.</p> : null}
      {subjectsError || linksError ? <p className="mt-5 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">Erro ao carregar disciplinas: {subjectsError?.message || linksError?.message}. Aplique a migration 202612170003_private_lessons_subject_catalog.sql.</p> : null}
      <section className="mt-6 overflow-hidden rounded-2xl border border-[#dce5dc] bg-white">
        <div className="border-b border-[#e8eee7] px-5 py-4"><h2 className="font-semibold text-[#174638]">Contas cadastradas</h2><p className="mt-1 text-xs text-[#68756d]">Marque as disciplinas antes de salvar. Para aparecer ao aluno, o professor precisa estar habilitado e vinculado à disciplina.</p></div>
        <div className="divide-y divide-[#edf0eb]">
          {(profiles || []).map((profile) => {
            const teacher = access.get(profile.id);
            const enabled = teacher?.is_enabled === true;
            const selected = assigned.get(profile.id) || new Set<string>();
            return <div key={profile.id} className="px-5 py-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div><p className="font-semibold text-[#174638]">{profile.full_name || "Conta sem nome cadastrado"}</p><p className="mt-1 text-xs text-[#7b887f]">Perfil-base: {profile.role}</p></div>
                <span className={enabled ? "rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800" : "rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600"}>{enabled ? "Professor habilitado" : "Sem acesso"}</span>
              </div>
              <form action={setTeacherAccess} className="mt-4">
                <input type="hidden" name="profile_id" value={profile.id}/>
                <input type="hidden" name="enabled" value={enabled ? "false" : "true"}/>
                <input type="hidden" name="subject_selection_present" value="true"/>
                <p className="text-xs font-semibold uppercase tracking-wide text-[#668173]">Disciplinas que este professor pode ensinar</p>
                {subjects?.length ? <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {subjects.map(subject => <label key={subject.id} className="flex items-center gap-2 rounded-lg border border-[#e4ebe3] px-3 py-2 text-sm">
                    <input type="checkbox" name="subject_ids" value={subject.id} defaultChecked={selected.has(subject.id)} className="h-4 w-4 accent-[#174638]"/>
                    {subject.name}
                  </label>)}
                </div> : <p className="mt-2 text-sm text-[#68756d]">Cadastre primeiro as disciplinas na <Link className="font-semibold text-[#26745a] underline" href="/admin/professores/disciplinas">gestão de disciplinas</Link>. A habilitação do professor não depende desse cadastro.</p>}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-[#7b887f]">{selected.size} disciplina(s) vinculada(s)</p>
                  <button className={enabled ? "rounded-lg border border-red-200 px-4 py-2.5 text-xs font-semibold text-red-700" : "rounded-lg bg-[#174638] px-4 py-2.5 text-xs font-semibold text-white"}>{enabled ? "Salvar disciplinas e desabilitar" : "Habilitar professor e salvar disciplinas"}</button>
                </div>
              </form>
            </div>;
          })}
          {!profiles?.length && !error ? <p className="p-6 text-sm text-[#68756d]">Nenhuma conta encontrada.</p> : null}
        </div>
      </section>
      <p className="mt-5 text-sm text-[#68756d]">Catálogo de matérias: <Link href="/admin/professores/disciplinas" className="font-semibold text-[#26745a] underline">gerenciar disciplinas e catálogo →</Link></p>
    </div>
  </main>;
}
