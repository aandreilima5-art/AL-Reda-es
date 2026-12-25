import Link from "next/link";
import { getRequestUser } from "@/lib/supabase/server";
import {getWorkspaceContext} from "@/lib/workspace-context";

export type ProfessionalArea = "redacao" | "mentoria" | "cursos" | "aulas" | "monitoria";

export async function getProfessionalAreas(userId: string): Promise<ProfessionalArea[]> {
  const access=await getWorkspaceContext(userId);
  const areas: ProfessionalArea[]=[];
  if(access.corrector)areas.push("redacao");
  if(access.role==="mentor"||access.role==="admin"||access.mentor)areas.push("mentoria");
  if(access.instructor)areas.push("cursos");
  if(access.teacher)areas.push("aulas");
  if(access.interactive)areas.push("monitoria");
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
  const user=await getRequestUser();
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
