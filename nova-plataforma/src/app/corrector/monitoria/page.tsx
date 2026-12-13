import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import MonitoringCalendar from "./calendar";

export default async function CorrectorMonitoringPage() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  const { data: correctorAccess } = await supabase.from("corrector_profiles").select("profile_id,is_available").eq("profile_id", user.id).maybeSingle();
  if (!profile || !["corrector","mentor"].includes(profile.role) || !correctorAccess?.is_available) redirect("/");
  return <main className="min-h-screen bg-[#f5f6f1] text-[#20382d]">
    <header className="border-b border-[#e1e7df] bg-white"><div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-5"><Link href="/corrector" className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#174638] text-sm font-semibold text-[#f3f1e9]">AM</span><span className="text-sm font-semibold text-[#174638]">Painel do corretor</span></Link><Link href="/corrector" className="text-sm font-medium text-[#547365]">Voltar à área do corretor</Link></div></header>
    <div className="mx-auto max-w-7xl px-6 py-10"><p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#668173]">Monitoria</p><h1 className="mt-2 text-3xl font-semibold text-[#173f33]">Minha agenda</h1><p className="mt-2 max-w-3xl text-sm leading-6 text-[#68756d]">Escolha uma semana e clique nos blocos de 30 minutos para liberar os horários em que os alunos poderão agendar monitorias. A faixa exibida vai das 6h às 22h.</p><MonitoringCalendar /></div>
  </main>;
}
