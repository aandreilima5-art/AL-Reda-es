import { getRequestRoleProfile } from "@/lib/workspace-context";
import Link from "next/link";
import {redirect} from "next/navigation";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";
import EssayThemeDownloads from "@/components/essay-theme-downloads";

const pageSize=12;
export default async function StudentEssayThemes({searchParams}:{searchParams:Promise<{page?:string}>}){
 const supabase=await createSupabaseServerClient();
 const user=await getRequestUser();
 if(!user)redirect("/login");
 const profile=await getRequestRoleProfile(user.id);
 if(profile?.role!=="student")redirect("/");
 const now=new Date().toISOString();
 const {data:enrollments,error:enrollmentError}=await supabase.from("course_enrollments").select("course_id,courses(title)").eq("student_id",user.id).eq("status","active").lte("starts_at",now).or(`ends_at.is.null,ends_at.gt.${now}`);
 const courses=new Map((enrollments||[]).map(e=>[e.course_id,(e.courses as unknown as {title:string}|null)?.title||"Seu curso"]));
 const ids=[...courses.keys()];
 const {page:rawPage}=await searchParams;
 const page=Math.max(1,Math.min(10000,Math.floor(Number(rawPage)||1)));
 const {data:themes,error,count}=await supabase.from("essay_prompts").select("id,title,statement,course_id,support_pdf_name,answer_sheet_pdf_name",{count:"exact"}).eq("status","published")
  .or(ids.length?`course_id.is.null,course_id.in.(${ids.join(",")})`:"course_id.is.null")
  .order("created_at",{ascending:false}).order("id").range((page-1)*pageSize,page*pageSize-1);
 return <main className="min-h-screen bg-[#f5f6f1] text-[#20382d]">
  <header className="border-b border-[#e1e7df] bg-white"><div className="mx-auto max-w-6xl px-6 py-5"><Link href="/student/redacoes" className="text-sm font-semibold text-[#477763]">← Minhas redações</Link></div></header>
  <div className="mx-auto max-w-6xl px-6 py-9"><div data-rsa-page-title="cluster"><h1 className="text-3xl font-semibold text-[#173f33]">Banco de temas e PDFs</h1><p className="mt-2 text-sm text-[#68756d]">Consulte as propostas e baixe os materiais disponíveis para praticar.</p></div>
  {error||enrollmentError?<p role="alert" className="mt-5 rounded-xl bg-amber-50 p-4 text-sm text-amber-800">Não foi possível carregar todos os temas. Atualize a página.</p>:null}
  <div className="mt-6 grid gap-4 md:grid-cols-2">{(themes||[]).map(t=><article key={t.id} className="rounded-2xl border border-[#e1e7df] bg-white p-5"><p className="text-xs font-semibold text-[#477763]">{t.course_id?courses.get(t.course_id):"Tema geral"}</p><h2 className="mt-2 font-semibold">{t.title}</h2><details className="mt-3 text-sm"><summary className="cursor-pointer font-medium">Ler proposta</summary><p className="mt-2 whitespace-pre-wrap break-words leading-6">{t.statement}</p></details><EssayThemeDownloads themeId={t.id} supportName={t.support_pdf_name} sheetName={t.answer_sheet_pdf_name}/>{!t.support_pdf_name&&!t.answer_sheet_pdf_name&&<p className="mt-3 text-xs text-[#68756d]">Sem arquivos anexados.</p>}</article>)}</div>
  {!error&&!themes?.length&&<p className="mt-6 text-sm">Nenhum tema nesta página.</p>}
  <nav className="mt-6 flex items-center justify-between gap-3 text-sm font-semibold">{page>1?<Link href={`?page=${page-1}`}>← Anterior</Link>:<span/>}<span className="text-xs font-normal">Página {page}</span>{(count||0)>page*pageSize?<Link href={`?page=${page+1}`}>Próxima →</Link>:<span/>}</nav>
  </div>
 </main>;
}
