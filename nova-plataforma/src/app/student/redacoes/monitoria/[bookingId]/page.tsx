import Link from "next/link";
import {getPartnerMember} from "@/lib/partnerships/server";
import MonitoringCriterionResults from "@/components/pedagogy/monitoring-criterion-results";
import {notFound,redirect} from "next/navigation";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";

export default async function MonitoringFeedbackPage({params}:{params:Promise<{bookingId:string}>}){
 const {bookingId}=await params;
 if(!/^[0-9a-f-]{36}$/i.test(bookingId))notFound();
 const s=await createSupabaseServerClient();
 const user=await getRequestUser();if(!user)redirect("/login");
 const partner=await getPartnerMember(user.id);
 const {data:result,error}=await s.from("essay_monitoring_feedback")
  .select("booking_id,title,score,score_max,feedback,improvements,next_steps,published_at,rubric_snapshot,criterion_scores,corrected_pdf_path")
  .eq("student_id",user.id).eq("booking_id",bookingId).eq("published",true).maybeSingle();
 if(error||!result)notFound();
 const {data:signed}=result.corrected_pdf_path?await s.storage.from("monitoring-corrections").createSignedUrl(result.corrected_pdf_path,300):{data:null};
 const pdfUrl=signed?.signedUrl;
 const sections=[["Parecer do monitor",result.feedback],["Pontos de melhoria",result.improvements],["Orientações e próximos passos",result.next_steps]];
 return <main className="min-h-screen bg-[#f5f6f1] text-[#20382d]">
 <header className="border-b border-[#e1e7df] bg-white"><div className="mx-auto max-w-5xl px-6 py-5"><Link href={partner?"/parceria":"/student/historico#redacoes"} className="text-sm font-semibold text-[#477763]">← Histórico de redações</Link></div></header>
 <div className="mx-auto max-w-5xl px-6 py-9"><div data-rsa-page-title="cluster"><p className="text-sm font-semibold text-[#477763]">Monitoria de redação</p><h1 className="mt-2 text-3xl font-semibold text-[#173f33]">{result.title||"Devolutiva da monitoria"}</h1>
 <p className="mt-2 text-sm text-[#68756d]">Disponibilizada em {new Date(result.published_at).toLocaleDateString("pt-BR",{timeZone:"America/Recife"})}</p></div>
 <section className="mt-6 rounded-2xl border border-[#cbdccf] bg-white p-6">
 <div className="flex flex-wrap items-end justify-between gap-3"><h2 className="text-xl font-semibold text-[#174638]">Resultado da monitoria</h2>{result.score!=null?<div className="text-right"><p className="text-xs text-[#68756d]">Nota</p><p className="text-4xl font-semibold tabular-nums text-[#174638]">{Number(result.score).toLocaleString("pt-BR")} <span className="text-lg text-[#68756d]">/ {Number(result.score_max).toLocaleString("pt-BR")}</span></p></div>:<p className="text-sm text-[#68756d]">Sem nota atribuída</p>}</div>
 <MonitoringCriterionResults rubric={result.rubric_snapshot} criteria={result.criterion_scores}/>
 {result.corrected_pdf_path&&<div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#cbdccf] bg-[#eef4ee] p-4"><div><h3 className="font-semibold text-[#174638]">Redação corrigida</h3><p className="mt-1 text-xs text-[#68756d]">PDF com as correções do seu monitor.</p></div>{pdfUrl?<a href={pdfUrl} target="_blank" rel="noopener noreferrer" className="rounded-xl bg-[#174638] px-4 py-2.5 text-sm font-semibold text-white">Abrir PDF corrigido</a>:<p className="text-sm text-red-700">Arquivo indisponível no momento. Atualize a página.</p>}</div>}

 {sections.filter(([,value])=>value).map(([title,value])=><div key={title} className="mt-6 border-t border-[#e7ece6] pt-5"><h3 className="font-semibold text-[#174638]">{title}</h3><p className="mt-2 whitespace-pre-wrap break-words text-sm leading-7 text-[#34483d]">{value}</p></div>)}
 </section></div></main>;
}
