import Link from "next/link";
import {redirect} from "next/navigation";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {createMentorshipEnrollment,promoteMentor,assignMentorshipMentor} from "./actions";

export default async function AdminMentorshipPage({searchParams}:{searchParams:Promise<{enrolled?:string;mentor?:string}>}){
 const supabase=await createSupabaseServerClient();
 const {data:{user}}=await supabase.auth.getUser();
 if(!user) redirect("/login");
 const {data:profile}=await supabase.from("profiles").select("role").eq("id",user.id).single();
 if(profile?.role!=="admin") redirect("/");
 const [{data:products,error:productsError},{data:allProfiles},{data:mentorAccessRows},{data:enrollments},params]=await Promise.all([
  supabase.from("billing_products").select("id,title,description,price,original_price,is_on_sale,mentorship_credits,display_location,is_active").eq("is_active",true).gt("mentorship_credits",0).in("display_location",["mentoria","both"]).order("created_at",{ascending:false}),
  supabase.from("profiles").select("id,full_name,role").neq("role","admin").order("full_name"),
  supabase.from("mentor_profiles").select("profile_id").eq("is_enabled",true),
  supabase.from("mentorship_enrollments").select("id,status,created_at,billing_product_id,profiles:student_id(full_name),mentorship_plans(title),mentors:mentor_id(full_name)").order("created_at",{ascending:false}),
  searchParams
 ]);
 const students=(allProfiles||[]).filter(p=>p.role==="student");
 const mentorIds=new Set((mentorAccessRows||[]).map(m=>m.profile_id));
 const mentors=(allProfiles||[]).filter(p=>p.role==="mentor"||mentorIds.has(p.id));
 const mentorCandidates=allProfiles||[];
 const productById=new Map((products||[]).map(p=>[p.id,p]));
 const money=(value:number)=>Number(value||0).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
 return <main className="min-h-screen bg-[#f7f7fb] px-5 py-10 text-[#25233a]"><div className="mx-auto max-w-6xl">
  <Link href="/admin" className="text-sm text-[#6d6594]">← Painel administrativo</Link>
  <div className="mt-6 flex flex-wrap items-end justify-between gap-4"><div><h1 className="text-3xl font-bold">Gestão de mentoria</h1><p className="mt-2 text-sm text-[#6d6a7e]">Gerencie mentores, matrículas e acompanhamento dos alunos.</p></div><Link href="/admin/planos" className="rounded-xl bg-[#7562c9] px-4 py-3 text-sm font-semibold text-white">Gerenciar planos e créditos →</Link></div>
  {params.mentor?<p role="status" className="mt-4 rounded-xl bg-green-50 p-3 text-sm text-green-800">Acesso de mentor habilitado.</p>:null}
  {params.enrolled?<p role="status" className="mt-4 rounded-xl bg-green-50 p-3 text-sm text-green-800">Aluno vinculado à mentoria.</p>:null}
  <section className="mt-8 rounded-2xl border border-[#e7e3f1] bg-white p-6"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-semibold">Planos vinculados à mentoria</h2><p className="mt-1 text-sm text-[#777389]">Esta lista é sincronizada com Planos e Produtos. Só aparecem planos ativos com créditos de mentoria e exibição na área de mentoria.</p></div><Link href="/admin/planos" className="text-sm font-semibold text-[#7562c9] underline">Editar planos</Link></div>
   {productsError?<p role="alert" className="mt-4 text-sm text-red-700">Não foi possível carregar os planos: {productsError.message}</p>:null}
   <div className="mt-4 grid gap-3 md:grid-cols-2">{(products||[]).map(p=><article key={p.id} className="rounded-xl border border-[#e8e3f3] bg-[#fbfaff] p-4"><div className="flex items-start justify-between gap-3"><h3 className="font-semibold">{p.title}</h3><span className="rounded-full bg-[#eee9fb] px-2.5 py-1 text-xs font-semibold text-[#6855ad]">{p.mentorship_credits} crédito(s)</span></div><p className="mt-2 text-sm text-[#6d6a7e]">{p.description||"Sem descrição cadastrada."}</p><p className="mt-3 font-semibold text-[#4e4385]">{p.is_on_sale&&p.original_price?<><span className="mr-2 text-xs text-[#999] line-through">{money(p.original_price)}</span>{money(p.price)} promocional</>:money(p.price)}</p></article>)}
   {!productsError&&(!products||products.length===0)?<p className="rounded-xl border border-dashed border-[#d9d3e8] p-5 text-sm text-[#777389] md:col-span-2">Nenhum plano elegível ainda. Cadastre um plano em Planos e Produtos, informe pelo menos 1 crédito de mentoria e selecione “Somente mentoria” ou “Ambas”.</p>:null}</div>
  </section>
  <section className="mt-6 rounded-2xl border border-[#e7e3f1] bg-white p-6"><h2 className="text-xl font-semibold">Cadastrar mentor da plataforma</h2><p className="mt-2 text-sm text-[#777389]">Selecione uma conta existente para habilitar Mentoria sem remover as funções de corretor, professor ou instrutor que ela já possui.</p><form action={promoteMentor} className="mt-4 flex flex-col gap-3 sm:flex-row"><select name="profile_id" required className="min-w-0 flex-1 rounded-xl border border-[#dedbea] p-3"><option value="">Selecione a conta do futuro mentor</option>{mentorCandidates.map(m=><option key={m.id} value={m.id}>{m.full_name||m.id}</option>)}</select><button className="rounded-xl bg-[#7562c9] px-5 py-3 font-bold text-white">Habilitar como mentor</button></form></section>
  <section className="mt-6 rounded-2xl border border-[#e7e3f1] bg-white p-6"><h2 className="text-xl font-semibold">Vincular aluno manualmente</h2><p className="mt-1 text-sm text-[#777389]">Use apenas para concessões administrativas. Compras confirmadas geram a matrícula automaticamente.</p><form action={createMentorshipEnrollment} className="mt-4 grid gap-3 md:grid-cols-3">
   <label className="text-sm font-medium">Aluno<select name="student_id" required className="mt-1 w-full rounded-xl border border-[#dedbea] p-3"><option value="">Selecione</option>{students.map(s=><option key={s.id} value={s.id}>{s.full_name||s.id}</option>)}</select></label>
   <label className="text-sm font-medium">Plano com crédito de mentoria<select name="product_id" required className="mt-1 w-full rounded-xl border border-[#dedbea] p-3"><option value="">Selecione</option>{(products||[]).map(p=><option key={p.id} value={p.id}>{p.title} · {p.mentorship_credits} crédito(s)</option>)}</select></label>
   <label className="text-sm font-medium">Mentor (opcional)<select name="mentor_id" className="mt-1 w-full rounded-xl border border-[#dedbea] p-3"><option value="">Atribuir depois</option>{mentors.map(m=><option key={m.id} value={m.id}>{m.full_name||m.id}</option>)}</select></label>
   <div className="md:col-span-3"><button disabled={!products?.length} className="rounded-xl bg-[#7562c9] px-5 py-3 font-bold text-white disabled:opacity-40">Vincular aluno</button></div>
  </form></section>
  <section className="mt-10"><h2 className="text-xl font-semibold">Matrículas recentes</h2><div className="mt-4 space-y-3">{(enrollments||[]).map((e:any)=>{const linkedProduct=e.billing_product_id?productById.get(e.billing_product_id):null;return <article key={e.id} className="rounded-xl border border-[#e7e3f1] bg-white p-4"><p className="font-semibold">{e.profiles?.full_name||"Aluno"} · {linkedProduct?.title||e.mentorship_plans?.title||"Mentoria"}</p><p className="mt-1 text-sm text-[#777389]">Mentor: {e.mentors?.full_name||"A definir"} · Situação: {e.status}</p><form action={assignMentorshipMentor} className="mt-3 flex flex-col gap-2 sm:flex-row"><input type="hidden" name="enrollment_id" value={e.id}/><select name="mentor_id" required defaultValue="" className="min-w-0 flex-1 rounded-lg border border-[#dedbea] p-2 text-sm"><option value="" disabled>Vincular ou trocar mentor</option>{mentors.map(m=><option key={m.id} value={m.id}>{m.full_name||m.id}</option>)}</select><button className="rounded-lg border border-[#dedbea] px-3 py-2 text-xs font-semibold">Salvar mentor</button></form></article>})}{(!enrollments||enrollments.length===0)?<p>Nenhuma matrícula criada ainda.</p>:null}</div></section>
 </div></main>;
}
