import Link from "next/link";
import ExamDownloads from "@/components/question-bank/exam-downloads";
import {notFound} from "next/navigation";
import {questionClient,attachImages} from "@/lib/question-bank/server";
import {RunPlayer} from "@/components/question-bank/practice";
import {type Run,secondary} from "@/lib/question-bank/types";
export const dynamic="force-dynamic";
export default async function SimulationPage({params}:{params:Promise<{id:string}>}){
 const {id}=await params;if(!/^[0-9a-f-]{36}$/i.test(id))notFound();
 const {s}=await questionClient();const {data,error}=await s.rpc("qb_get_run",{p_id:id});if(error||!data)notFound();
 const run=data as Run;
 run.questions=await attachImages(s,run.questions);
 return <main className="min-h-screen bg-[var(--rsa-bg)] text-[var(--rsa-text)]"><div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 space-y-5"><Link className={secondary+" inline-block"} href="/student/questoes?tab=desempenho">← Histórico de simulados</Link><div data-rsa-page-title="cluster"><h1 className="text-2xl font-bold">{run.title}</h1></div><ExamDownloads id={id} scope="run"/><RunPlayer run={run}/></div></main>
}
