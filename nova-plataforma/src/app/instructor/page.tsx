import {BrandImage} from "@/components/design-provider";
import {APPLICATION_BRANDS} from "@/lib/application-brand";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";
import { ProfessionalAreaSwitcher } from "@/components/professional-area-switcher";

type InstructorCourse = {
  course_id: string;
  active: boolean;
  courses: { id: string; title: string; slug: string; description: string | null; status: string } | null;
};

export default async function InstructorDashboardPage() {
  const supabase = await createSupabaseServerClient();
  const user=await getRequestUser();

  if (!user) redirect("/login");

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("full_name, role")
    .eq("id", user.id)
    .single();

  if (profileError || !profile) redirect("/");

  const { data: instructorAccess } = await supabase
    .from("course_instructors")
    .select("course_id")
    .eq("instructor_id", user.id)
    .eq("active", true)
    .limit(1);

  if (!instructorAccess?.length) redirect("/");

  const { data: assignments, error } = await supabase
    .from("course_instructors")
    .select("course_id,active,courses(id,title,slug,description,status)")
    .eq("instructor_id", user.id)
    .eq("active", true);

  const courses = (assignments || []) as unknown as InstructorCourse[];
  const displayName = profile.full_name?.trim() || "Instrutor";

  return (
    <main className="min-h-screen bg-[#f5f6f1] text-[#20382d]">
      <header className="border-b border-[#e1e7df] bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-5">
          <Link href="/instructor" className="flex items-center gap-3">
            <BrandImage brand="mentoria" alt={APPLICATION_BRANDS.mentoria.name} className="h-10 w-10 rounded-full object-contain ring-1 ring-white/20" />
            <span className="text-sm font-semibold tracking-tight text-[#174638]">Painel do instrutor</span>
          </Link>
          <ProfessionalAreaSwitcher current="cursos" />
          <span className="text-sm text-[#68756d]">{displayName}</span>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-6 py-12">
        <div data-rsa-page-title="cluster"><p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#668173]">Área de ensino</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#173f33]">Olá, {displayName}.</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-[#68756d]">
          Aqui estão os cursos aos quais você foi associado. Você poderá organizar e publicar conteúdos dentro desses cursos.
        </p><Link href="/profissional/listas" className="rsa-action mt-4 inline-block rounded-xl px-4 py-3 text-sm font-semibold">Listas de exercícios</Link></div>

        {error ? (
          <p className="mt-8 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            Não foi possível carregar seus cursos: {error.message}
          </p>
        ) : courses.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-dashed border-[#cbd8cd] bg-white/70 p-10 text-center">
            <h2 className="font-semibold text-[#174638]">Nenhum curso associado</h2>
            <p className="mt-2 text-sm text-[#68756d]">Peça ao administrador para vincular seu perfil a um curso.</p>
          </div>
        ) : (
          <section className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {courses.filter((item) => item.courses).map(({ course_id, courses: course }) => (
              <article key={course_id} className="rounded-2xl border border-[#e1e7df] bg-white p-6">
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#668173]">Curso associado</p>
                <h2 className="mt-2 text-lg font-semibold text-[#174638]">{course!.title}</h2>
                {course!.description ? <p className="mt-2 line-clamp-3 text-sm leading-6 text-[#68756d]">{course!.description}</p> : null}
                <p className="mt-4 text-xs text-[#7b887f]">Status: {course!.status === "published" ? "Publicado" : course!.status}</p>
                <Link href={`/instructor/cursos/${course_id}`} className="mt-5 inline-flex rounded-xl bg-[#174638] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#205b49]">
                  Gerenciar conteúdo
                </Link>
              </article>
            ))}
          </section>
        )}
      </div>
    </main>
  );
}
