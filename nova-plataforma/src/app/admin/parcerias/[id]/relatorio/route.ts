import {adminReport} from "@/lib/partnerships/report";
import {reportCsv,reportPdf,evaluationsCsv} from "@/lib/partnerships/report-export";
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){
 const {id}=await params;const q=new URL(request.url).searchParams;
 const report=await adminReport(id,q.get("mes"),q.get("turma"));
 if(!report)return new Response("Relatório indisponível",{status:404});
 return q.get("tipo")==="pdf"?reportPdf(report):q.get("tipo")==="avaliacoes"?evaluationsCsv(report):reportCsv(report);
}
