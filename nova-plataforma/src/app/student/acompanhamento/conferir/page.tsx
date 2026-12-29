import Link from "next/link";
import {redirect} from "next/navigation";
import {createSupabaseServerClient,getRequestUser} from "@/lib/supabase/server";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
import {getRequestRoleProfile} from "@/lib/workspace-context";
import AutoSheet from "@/components/simulado/auto-sheet";
import AutoResultCard from "@/components/simulado/auto-result";
import type {AutoExam,AutoResult} from "@/components/simulado/auto-types";
export const dynamic="force-dynamic";
export default async function ConferirPage(){
 const user=await getRequestUser();if(!user)redirect("/login");
 const p=await getRequestRoleProfile(user.id);if(p?.role!=="student")redirect("/");
 const s=await createSupabaseServerClient(),admin=createSupabaseAdminClient();
 const [{data:exams,error},{data:results,error:historyError}]=await Promise.all([admin.from("simulado_exams").select("id,title,question_count,alternatives,original_start,source_key").eq("published",true).order("title"),s.from("simulado_auto_submissions").select("id,exam_title,question_count,correct_count,wrong_count,blank_count,annulled_count,groups,detail,created_at").eq("student_id",user.id).order("created_at",{ascending:false}).limit(30)]);
 return <main className="mx-auto max-w-6xl space-y-5 px-4 py-8"><Link href="/student/acompanhamento" className="text-sm text-[var(--rsa-link)]">← Acompanhamento de simulados</Link><h1 className="text-3xl font-bold">Conferência de gabarito</h1><p className="text-sm text-[var(--rsa-muted)]">Resultado automático e gratuito para alunos, sem agendamento nem consumo de crédito. A chamada individual com monitor continua opcional.</p>
 {error?<p role="alert">Não foi possível carregar o banco de provas.</p>:<AutoSheet exams={(exams||[]) as AutoExam[]} aiEnabled={!!process.env.OPENAI_API_KEY}/>}
 <h2 className="text-xl font-semibold">Minhas conferências recentes</h2>{historyError?<p>Não foi possível carregar o histórico.</p>:!results?.length?<p className="text-sm">Nenhuma conferência realizada.</p>:results.map(r=><AutoResultCard key={r.id} result={r as AutoResult}/>)}
 </main>;
}
