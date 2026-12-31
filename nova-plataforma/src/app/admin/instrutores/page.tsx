import { getRequestRoleProfile } from "@/lib/workspace-context";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";
import { assignInstructor, deactivateInstructorCourse, setInstructorRole } from "./actions";

type Profile = { id: string; full_name: string | null; role: "student" | "instructor" | "admin" | "corrector"; created_at: string };
type Course = { id: string; title: string; status: string };
type Assignment = { instructor_id: string; course_id: string; active: boolean };

export default async function AdminInstructorsPage() {
  const supabase = await createSupabaseServerClient();
  const user=await getRequestUser();
  if (!user) redirect("/login");
  const me=await getRequestRoleProfile(user.id);
  if (me?.role !== "admin") redirect("/");

  const [{ data: profiles, error: profilesError }, { data: courses }, { data: assignments }] = await Promise.all([
    supabase.from("profiles").select("id,full_name,role,created_at").in("role", ["student", "instructor"]).order("full_name"),
    supabase.from("courses").select("id,title,status").order("title"),
    supabase.from("course_instructors").select("instructor_id,course_id,active")
  ]);

  const people = (profiles || []) as Profile[];
  const courseList = (courses || []) as Course[];
  const links = (assignments || []) as Assignment[];
  const instructors = people.filter((person) => person.role === "instructor");
  const students = people.filter((person) => person.role === "student");

  return (
    <main className="min-h-screen bg-[#f5f6f1] text-[#20382d]">
      <header className="border-b border-[#e1e7df] bg-white"><div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-5"><Link href="/admin" className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#174638] text-sm font-semibold text-[#f3f1e9]">AM</span><span className="text-sm font-semibold text-[#174638]">Painel administrativo</span></Link><Link href="/admin" className="text-sm font-medium text-[#547365]">Voltar ao painel</Link></div></header>
      <div className="mx-auto max-w-7xl px-6 py-10">
        <div data-rsa-page-title="cluster"><p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#668173]">Equipe acadêmica</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#173f33]">Instrutores</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-[#68756d]">Promova contas existentes a instrutor e associe cada instrutor aos cursos que poderá administrar. A criação de contas continua sendo feita pelo administrador em Supabase Authentication.</p></div>

        <section className="mt-8 rounded-2xl border border-[#e1e7df] bg-white p-6 sm:p-8">
          <h2 className="text-lg font-semibold text-[#174638]">Promover aluno a instrutor</h2>
          <p className="mt-1 text-sm text-[#68756d]">A conta precisa existir e ter acessado a plataforma ao menos uma vez para possuir perfil.</p>
          <form action={setInstructorRole} className="mt-5 flex flex-col gap-3 sm:flex-row">
            <select name="user_id" required defaultValue="" className="min-w-0 flex-1 rounded-xl border border-[#dce4dc] bg-white px-4 py-3 text-sm"><option value="" disabled>Selecione uma conta de aluno</option>{students.map((person) => <option key={person.id} value={person.id}>{person.full_name || "Sem nome"} · {person.id.slice(0, 8)}</option>)}</select>
            <input type="hidden" name="promote" value="true" />
            <button className="rounded-xl bg-[#174638] px-5 py-3 text-sm font-semibold text-white">Promover a instrutor</button>
          </form>
        </section>

        <section className="mt-8">
          <div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-semibold text-[#174638]">Instrutores cadastrados</h2><span className="rounded-full bg-[#e8eee7] px-3 py-1 text-xs font-semibold text-[#547365]">{instructors.length} instrutores</span></div>
          {profilesError ? <p className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{profilesError.message}</p> : instructors.length === 0 ? <div className="rounded-2xl border border-dashed border-[#cbd8cd] bg-white p-8 text-center text-sm text-[#68756d]">Nenhum instrutor cadastrado ainda.</div> : <div className="space-y-4">
            {instructors.map((person) => {
              const personAssignments = links.filter((link) => link.instructor_id === person.id);
              return <article key={person.id} className="rounded-2xl border border-[#e1e7df] bg-white p-6">
                <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-semibold text-[#174638]">{person.full_name || "Instrutor sem nome"}</h3><p className="mt-1 text-xs text-[#849087]">ID: {person.id}</p></div><form action={setInstructorRole}><input type="hidden" name="user_id" value={person.id} /><input type="hidden" name="promote" value="false" /><button className="rounded-lg border border-[#e6d5d0] px-3 py-2 text-xs font-semibold text-[#8a5145]">Remover perfil de instrutor</button></form></div>
                <div className="mt-5 rounded-xl bg-[#f7f8f5] p-4"><h4 className="text-sm font-semibold text-[#315e49]">Associar a um curso</h4><form action={assignInstructor} className="mt-3 flex flex-col gap-3 sm:flex-row"><input type="hidden" name="user_id" value={person.id} /><select name="course_id" required defaultValue="" className="min-w-0 flex-1 rounded-lg border border-[#dce4dc] bg-white px-3 py-2.5 text-sm"><option value="" disabled>Selecione um curso</option>{courseList.map((course) => <option key={course.id} value={course.id}>{course.title} ({course.status})</option>)}</select><button className="rounded-lg bg-[#315e49] px-4 py-2.5 text-xs font-semibold text-white">Associar curso</button></form>
                {personAssignments.length > 0 ? <ul className="mt-4 space-y-2">{personAssignments.map((link) => <li key={link.course_id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#e4e9e2] bg-white px-3 py-2"><span className="text-sm text-[#53645a]">{courseList.find((course) => course.id === link.course_id)?.title || "Curso indisponível"}</span><div className="flex items-center gap-2"><span className={`text-xs font-semibold ${link.active ? "text-[#34704e]" : "text-[#8b8173]"}`}>{link.active ? "Ativo" : "Inativo"}</span>{link.active ? <form action={deactivateInstructorCourse}><input type="hidden" name="user_id" value={person.id} /><input type="hidden" name="course_id" value={link.course_id} /><button className="text-xs font-semibold text-[#8a5145]">Desativar</button></form> : null}</div></li>)}</ul> : <p className="mt-3 text-xs text-[#849087]">Ainda não há cursos associados.</p>}</div>
              </article>;
            })}
          </div>}
        </section>
      </div>
    </main>
  );
}
