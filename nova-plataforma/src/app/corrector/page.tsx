import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type Assignment={id:string;assigned_at:string;essays:{id:string;title:string;submitted_at:string|null;course_id:string|null;submission_text:string|null;storage_path:string|null;status:string}|null};

export default async function CorrectorDashboardPage({searchParams}:{searchParams:Promise<{completed?:string}>}) {
  const supabase=await createSupabaseServerClient();
  const {data:{user}}=await supabase.auth.getUser();
  if(!user) redirect("/login");
  const {data:profile,error:profileError}=await supabase.from("profiles").select("full_name,role").eq("id",user.id).single();
  const {data:accompanimentAccess}=await supabase.from("accompaniment_monitor_profiles").select("is_enabled").eq("profile_id",user.id).maybeSingle();\n  const {data:correctorAccess}=await supabase.from("corrector_profiles").select("profile_id,is_enabled").eq("profile_id",user.id).maybeSingle();
  if(profileError||!profile||!["corrector","mentor"].includes(profile.role)||!correctorAccess?.is_enabled) redirect("/");
  const [{data:rows,error},{count:completedCount}]=await Promise.all([
    supabase.from("essay_assignments").select("id,assigned_at,essays!inner(id,title,submitted_at,course_id,submission_text,storage_path,status)")
      .eq("corrector_id",user.id).eq("status","active").order("assigned_at",{ascending:true}),
    supabase.from("essay_corrections").select("id",{count:"exact",head:true}).eq("corrector_id",user.id).eq("status","completed")
  ]);
  const assignments=(rows||[]) as unknown as Assignment[];
  const name=profile.full_name?.trim()||"Corretor";
  const params=await searchParams;
  return <main className="min-h-screen bg-[#f5f6f1] text-[#20382d]"><header className="border-b border-[#e1e7df] bg-white"><div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-5"><Link href="/" className="flex items-center gap-3"><img src="/logo-redacoes.svg" alt="Redações S.A." className="h-10 w-10 rounded-full object-contain ring-1 ring-white/20" /><span className="text-sm font-semibold text-[#174638]">Painel do corretor</span></Link><span className="text-sm text-[#68756d]">{name}</span></div></header>
    <div className="mx-auto max-w-7xl px-6 py-10"><p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#668173]">Área de correção</p><h1 className="mt-2 text-3xl font-semibold text-[#173f33]">Suas redações</h1><div className="mt-5 flex flex-wrap gap-3"><Link href="/corrector/monitoria" className="inline-flex rounded-xl bg-[#174638] px-4 py-3 text-sm font-semibold text-white">Gerenciar agenda de monitoria →</Link>{profile.role==="mentor"?<Link href="/mentor" className="inline-flex rounded-xl border border-[#b9cbbd] px-4 py-3 text-sm font-semibold text-[#315e49]">Área de mentor →</Link>:null}{accompanimentAccess?.is_enabled?<Link href="/acompanhamento-monitor" className="inline-flex rounded-xl border border-[#b9cbbd] px-4 py-3 text-sm font-semibold text-[#315e49]">Agenda de simulados →</Link>:null}</div>
      {params.completed==="1"?<p role="status" className="mt-5 rounded-xl bg-green-50 p-4 text-sm text-green-800">Correção concluída e registrada.</p>:null}
      <section className="mt-7 grid gap-4 sm:grid-cols-2"><article className="rounded-2xl border border-[#e1e7df] bg-white p-5"><p className="text-sm text-[#68756d]">Na sua fila</p><p className="mt-2 text-3xl font-semibold text-[#174638]">{assignments.length}</p></article><article className="rounded-2xl border border-[#e1e7df] bg-white p-5"><p className="text-sm text-[#68756d]">Correções concluídas</p><p className="mt-2 text-3xl font-semibold text-[#174638]">{completedCount??0}</p></article></section>
      <section className="mt-9"><h2 className="text-xl font-semibold text-[#174638]">Fila de correções</h2>
        {error?<p className="mt-4 rounded-xl bg-red-50 p-4 text-sm text-red-700">Não foi possível carregar a fila: {error.message}</p>:assignments.length===0?<p className="mt-4 rounded-xl border border-dashed border-[#cbd8cd] bg-white p-8 text-sm text-[#68756d]">Você não possui redações atribuídas no momento.</p>:<div className="mt-4 space-y-3">{assignments.filter(a=>a.essays).map(a=><article key={a.id} className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#e1e7df] bg-white p-5"><div><h3 className="font-semibold text-[#174638]">{a.essays!.title}</h3><p className="mt-1 text-xs text-[#7b887f]">Recebida em {new Date(a.essays!.submitted_at||a.assigned_at).toLocaleString("pt-BR",{timeZone:"America/Recife"})}</p></div><Link href={`/corrector/redacoes/${a.id}`} className="rounded-xl bg-[#174638] px-4 py-2.5 text-sm font-semibold text-white">Abrir redação</Link></article>)}</div>}
      </section>
    </div>
  </main>;
}
