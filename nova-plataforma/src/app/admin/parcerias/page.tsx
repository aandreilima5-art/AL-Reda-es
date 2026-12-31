import Link from "next/link";
import {Building2,Users,Plus} from "lucide-react";
import {requireAdmin,type Institution} from "@/lib/partnerships/server";
import {InstitutionForm,panel} from "./ui";
export default async function PartnersAdmin({searchParams}:{searchParams:Promise<{error?:string;success?:string}>}){
 const db=await requireAdmin();const params=await searchParams;
 const [{data,error},{data:members}]=await Promise.all([db.from("partner_institutions").select("*").order("name"),db.from("partner_members").select("institution_id,role,active").eq("role","student")]);
 const institutions=(data||[]) as Institution[];
 return <main className="mx-auto max-w-6xl space-y-6 p-5 sm:p-8 text-[var(--rsa-text)]">
 <div data-rsa-page-title="group" className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-3xl font-bold tracking-tight">Parcerias educacionais</h1><p className="mt-1 text-sm opacity-70">Escolas, mentorias e cursinhos em ambientes exclusivos.</p></div><a href="#nova" className="rounded-xl bg-[#174638] px-4 py-3 text-sm font-semibold text-white"><Plus className="mr-1 inline" size={16}/> Nova parceria</a></div>
 {params.error&&<p role="alert" className="rounded-lg bg-red-100 p-3 text-red-800">{params.error}</p>}
 {error?<p role="alert" className="rounded-xl border border-amber-300 p-4">O módulo precisa da migration de parcerias no Supabase para funcionar.</p>:<>
 <div className="grid grid-cols-2 gap-3"><div className={panel}><Building2 size={20}/><p className="mt-2 text-sm opacity-70">Instituições ativas</p><strong className="text-3xl">{institutions.filter(i=>i.active).length}</strong></div><div className={panel}><Users size={20}/><p className="mt-2 text-sm opacity-70">Alunos ativos</p><strong className="text-3xl">{members?.filter(m=>m.active).length??0}</strong></div></div>
 <div className={panel}><h2 className="mb-4 text-lg font-semibold">Instituições</h2>{!institutions.length&&<p className="text-sm opacity-70">Nenhuma parceria cadastrada.</p>}{institutions.map(i=><Link key={i.id} href={"/admin/parcerias/"+i.id} className="flex items-center justify-between gap-3 border-b border-[var(--rsa-line)] py-4 last:border-0"><div><p className="font-semibold">{i.name}</p><p className="text-xs opacity-70">{members?.filter(m=>m.institution_id===i.id&&m.active).length||0} alunos ativos · {i.slug}</p></div><span className="text-sm">{i.active?"Ativa":"Inativa"} →</span></Link>)}</div>
 <details id="nova" open className={panel}><summary className="mb-4 cursor-pointer text-lg font-semibold">Cadastrar instituição</summary><InstitutionForm/></details></>}
 </main>;
}
