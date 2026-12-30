import {partnerReport} from "@/lib/partnerships/report";
import {reportPdf} from "@/lib/partnerships/report-export";
export async function GET(request:Request){
 const q=new URL(request.url).searchParams;
 const report=await partnerReport(q.get("mes"),q.get("turma"));
 if(!report)return new Response("Acesso negado",{status:403});
 return reportPdf(report);
}
