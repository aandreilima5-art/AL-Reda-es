import {getPublicDesign} from "@/lib/platform-design-server";
import Link from "next/link";
import MarketingNav from "@/components/marketing-nav";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const revalidate = 0;

export default async function AboutPage() {
  const {design}=await getPublicDesign();const config=design.redacao;
  const supabase = await createSupabaseServerClient();
  const { data: members } = await supabase.from("team_profiles")
    .select("id,name,role_title,responsibilities,bio,photo_path,photo_position_x,photo_position_y")
    .eq("is_published", true).order("sort_order").order("created_at");
  return <main className="rsa-marketing-page rsa-about-page min-h-screen bg-[#132232] text-white">
    <MarketingNav active="geral"/>
    <section className="mx-auto max-w-6xl px-6 py-20 md:py-28">
      <div data-rsa-page-title="cluster"><p className="text-xs font-bold uppercase tracking-[.2em] text-[#9fc0cf]">Redações S.A.</p>
      <h1 className="mt-4 max-w-3xl text-4xl font-black leading-tight sm:text-6xl">{config.about_title||"Por trás de cada trajetória, existe uma equipe."}</h1>
      <p className="mt-6 max-w-2xl text-lg leading-8 text-slate-300">{config.about_body||"Conheça as pessoas que constroem a Redações S.A., suas experiências, responsabilidades e o caminho que as trouxe até aqui."}</p></div>
    </section>
    <section className="border-y border-white/10 bg-[#101b27]">
      <div className="mx-auto max-w-6xl px-6 py-16">
        <h2 className="text-2xl font-bold sm:text-3xl">Nossa equipe</h2>
        <p className="mt-3 max-w-2xl leading-7 text-slate-300">Passe o mouse sobre um perfil para conhecer a trajetória de cada integrante. Em dispositivos móveis, toque no card.</p>
        {members?.length ? <div className="mt-9 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {members.map((member: any) => {
            const photo = member.photo_path ? supabase.storage.from("team-profiles").getPublicUrl(member.photo_path).data.publicUrl : null;
            return <article key={member.id} tabIndex={0} className="rsa-team-card group relative isolate min-h-[410px] overflow-hidden rounded-2xl border border-white/10 bg-[#172b3b] shadow-xl outline-none transition duration-300 hover:-translate-y-1 hover:border-[#9fc0cf]/60 focus-visible:ring-2 focus-visible:ring-[#9fc0cf]">
              {photo ? <img src={photo} alt={member.name} className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-105" style={{ objectPosition: member.photo_position_x + "% " + member.photo_position_y + "%" }}/> : <div className="rsa-team-placeholder absolute inset-0 flex items-center justify-center bg-[#20394b] text-6xl font-bold text-white/30">{member.name.slice(0,1).toUpperCase()}</div>}
              <div className="rsa-team-shade absolute inset-0"/>
              <div className="rsa-team-caption absolute inset-x-0 bottom-0 p-6 transition duration-300 group-hover:opacity-0 group-focus:opacity-0">
                <h3 className="text-2xl font-bold">{member.name}</h3><p className="mt-1 text-sm font-semibold text-[#b9d5df]">{member.role_title}</p>
                {member.responsibilities ? <p className="mt-3 line-clamp-3 text-sm leading-6 text-slate-200">{member.responsibilities}</p> : null}
              </div>
              <div className="rsa-team-bio absolute inset-0 z-10 block overflow-x-hidden overflow-y-auto overscroll-contain p-6 opacity-0 transition duration-300 touch-pan-y group-hover:opacity-100 group-focus:opacity-100">
                <p className="text-xs font-bold uppercase tracking-[.18em] text-[#9fc0cf]">{member.role_title}</p>
                <h3 className="mt-2 text-2xl font-bold">{member.name}</h3>
                {member.responsibilities ? <p className="mt-3 text-sm font-semibold leading-6 text-white">{member.responsibilities}</p> : null}
                {member.bio ? <p className="mt-4 whitespace-pre-line text-sm leading-7 text-slate-300">{member.bio}</p> : <p className="mt-4 text-sm leading-7 text-slate-400">Trajetória em breve.</p>}
              </div>
            </article>;
          })}
        </div> : <p className="mt-8 rounded-2xl border border-dashed border-white/15 p-8 text-sm text-slate-400">Nossa equipe será apresentada aqui em breve.</p>}
      </div>
    </section>
    <section className="mx-auto max-w-6xl px-6 py-16"><h2 className="text-2xl font-bold">{config.about_mission_title||"Uma plataforma construída por pessoas"}</h2><p className="mt-4 max-w-3xl leading-7 text-slate-300">{config.about_mission_body||"Acreditamos que a preparação ganha força quando conhecimento, acompanhamento e compromisso caminham juntos."}</p><Link href="/" className="mt-8 inline-flex rounded-full bg-[#477b91] px-6 py-3 font-bold text-white">Voltar ao início</Link></section>
    <footer className="border-t border-white/10 px-6 py-8 text-center text-xs text-slate-400">© {new Date().getFullYear()} Redações S.A.</footer>
  </main>;
}
