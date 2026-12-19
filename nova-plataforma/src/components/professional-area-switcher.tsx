import Link from "next/link";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type ProfessionalArea = "redacao" | "mentoria" | "cursos" | "aulas" | "monitoria";

export async function getProfessionalAreas(userId: string): Promise<ProfessionalArea[]> {
  const supabase = await createSupabaseServerClient();
  const [
    { data: profile },
    { data: corrector },
    { data: teacher },
    { data: mentorAccess },
    { data: instructors },
    { data: monitor }
  ] = await Promise.all([
    supabase.from("profiles").select("role").eq("id", userId).maybeSingle(),
    supabase.from("corrector_profiles").select("is_available").eq("profile_id", userId).maybeSingle(),
    supabase.from("private_teacher_profiles").select("is_enabled").eq("profile_id", userId).maybeSingle(),
    supabase.from("mentor_profiles").select("is_enabled").eq("profile_id", userId).maybeSingle(),
    supabase.from("course_instructors").select("course_id").eq("instructor_id", userId).eq("active", true).limit(1),
    supabase.from("interactive_monitor_profiles").select("is_enabled").eq("profile_id", userId).maybeSingle()
  ]);

  const areas: ProfessionalArea[] = [];
  if (corrector?.is_available === true) areas.push("redacao");
  if (profile?.role === "mentor" || profile?.role === "admin" || mentorAccess?.is_enabled === true) areas.push("mentoria");
  if ((instructors?.length ?? 0) > 0) areas.push("cursos");
  if (teacher?.is_enabled === true) areas.push("aulas");
  if (monitor?.is_enabled === true) areas.push("monitoria");
  return areas;
}

const labels: Record<ProfessionalArea, string> = {
  redacao: "Redação",
  mentoria: "Mentoria",
  cursos: "Cursos",
  aulas: "Aulas particulares",
  monitoria: "Monitoria"
};

const destinations: Record<ProfessionalArea, string> = {
  redacao: "/corrector",
  mentoria: "/mentor",
  cursos: "/instructor",
  aulas: "/professor",
  monitoria: "/monitoria-interativa"
};

export async function ProfessionalAreaSwitcher({ current }: { current: ProfessionalArea }) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const areas = await getProfessionalAreas(user.id);
  if (areas.length < 2) return null;

  return (
    <nav aria-label="Ambientes profissionais" className="flex items-center justify-center">
      <div className="inline-flex flex-wrap rounded-full border border-white/15 bg-[#071b2b] p-1 shadow-inner">
        {areas.map((area) => (
          <Link key={area} href={destinations[area]} aria-current={area === current ? "page" : undefined}
            className={area === current
              ? "rounded-full bg-[#20d6a0] px-4 py-2 text-sm font-bold text-[#06283a] shadow-sm"
              : "rounded-full px-4 py-2 text-sm font-semibold text-slate-300 transition hover:bg-white/10 hover:text-white"}>
            {labels[area]}
          </Link>
        ))}
      </div>
    </nav>
  );
}
