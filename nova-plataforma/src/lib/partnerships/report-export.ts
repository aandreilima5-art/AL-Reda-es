import "server-only";
import {PDFDocument,StandardFonts,rgb} from "pdf-lib";
import {monthLabel} from "./analytics";
import type {Report} from "./report";
const csv=(value:unknown)=>'"'+String(value??"").replace(/^[\s]*[=+@-]/,"'$&").replaceAll('"','""')+'"';
const klass=(r:Report,id:string|null)=>r.classes.find(c=>c.id===id)?.name||"Sem turma";
const grade=(r:Report["rows"][number])=>r.latest?r.latest.score+"/"+r.latest.maximum:"Sem nota";
const delta=(r:Report["rows"][number])=>r.evolution===null?"-":r.evolution.toFixed(1);
const headers=["Aluno","Turma","Envios escritos","Pendências atuais","Devolutivas escritas","Devolutivas vídeo","Última nota","Evolução (p.p.)","Débitos correção","Débitos monitoria","Saldo atual correção","Saldo atual monitoria"];
export function reportCsv(r:Report){
 const rows=r.rows.map(s=>[s.name,klass(r,s.class_id),s.sent,s.pending,s.written,s.video,grade(s),delta(s),s.essay.debited,s.monitoring.debited,s.essay.balance,s.monitoring.balance]);
 return new Response("\uFEFF"+[headers,...rows].map(row=>row.map(csv).join(";")).join("\r\n"),{headers:{"Content-Type":"text/csv; charset=utf-8","Content-Disposition":"attachment; filename=relatorio-institucional.csv","Cache-Control":"private, no-store"}});
}
export function evaluationsCsv(r:Report){
 const byId=new Map(r.rows.map(s=>[s.user_id,s]));
 const lines=[["Aluno","Turma","Redação","Modalidade","Data da devolutiva","Nota","Nota máxima"],...r.results.map(x=>[byId.get(x.student_id)?.name,klass(r,byId.get(x.student_id)?.class_id||null),x.title,x.type==="video"?"Vídeo":"Escrita",x.date.slice(0,10),x.score,x.maximum])];
 return new Response("\uFEFF"+lines.map(row=>row.map(csv).join(";")).join("\r\n"),{headers:{"Content-Type":"text/csv; charset=utf-8","Content-Disposition":"attachment; filename=desempenho-institucional.csv","Cache-Control":"private, no-store"}});
}
export async function reportPdf(r:Report){
 const doc=await PDFDocument.create();const font=await doc.embedFont(StandardFonts.Helvetica),bold=await doc.embedFont(StandardFonts.HelveticaBold);
 // WinAnsi standard fonts support Portuguese; replace unsupported glyphs rather than breaking export.
 const safe=(s:unknown)=>String(s??"").normalize("NFC").replace(/[^\x20-\x7e\xa0-\xff]/g," ").replace(/\s+/g," ").trim();
 const trim=(s:unknown,width:number,size:number,f=font)=>{let t=safe(s);if(f.widthOfTextAtSize(t,size)<=width)return t;while(t.length&&f.widthOfTextAtSize(t+"...",size)>width)t=t.slice(0,-1);return t+"...";};
 const green=rgb(.09,.27,.22),ink=rgb(.12,.20,.17),gray=rgb(.36,.4,.38);
 let page=doc.addPage([842,595]),y=0;
 function header(first:boolean){
  page.drawRectangle({x:0,y:520,width:842,height:75,color:green});
  page.drawText("REDAÇÕES S.A.  |  RELATÓRIO INSTITUCIONAL",{x:28,y:565,size:11,font:bold,color:rgb(1,1,1)});
  page.drawText(trim(r.institution.name,785,22,bold),{x:28,y:536,size:22,font:bold,color:rgb(1,1,1)});
  page.drawText(trim(monthLabel(r.month)+"  |  "+(r.classId?klass(r,r.classId):"Todas as turmas")+"  |  "+r.rows.length+" alunos ativos",786,10),{x:28,y:500,size:10,font,color:gray});
  y=478;
  if(first){
   const total=(k:"sent"|"pending"|"written"|"video")=>r.rows.reduce((n,s)=>n+s[k],0);
   page.drawText("Envios: "+total("sent")+"     Devolutivas escritas: "+total("written")+"     Devolutivas vídeo: "+total("video")+"     Pendências atuais: "+total("pending"),{x:28,y,size:11,font:bold,color:ink});y-=22;
   page.drawText("Última nota média: "+(r.stats.average===null?"-":r.stats.average.toFixed(1)+"%")+"     Evolução média: "+(r.stats.evolution===null?"-":r.stats.evolution.toFixed(1)+" p.p."),{x:28,y,size:11,font,color:ink});y-=26;
  }
  page.drawRectangle({x:28,y:y-9,width:786,height:20,color:rgb(.91,.95,.92)});
  const cells=["Aluno","Turma","Envios","Pend.","Escritas","Vídeo","Última nota","Evol. p.p.","Saldo corr.","Saldo vídeo"];
  const xpos=[34,218,328,382,433,489,538,609,678,750];
  cells.forEach((s,i)=>page.drawText(s,{x:xpos[i],y:y-2,size:8,font:bold,color:green}));
  y-=26;
 }
 header(true);
 const x=[34,218,328,382,433,489,538,609,678,750],w=[178,104,48,45,50,44,66,64,66,60];
 for(const [idx,s] of r.rows.entries()){
  if(y<65){page=doc.addPage([842,595]);header(false);}
  if(idx%2===0)page.drawRectangle({x:28,y:y-6,width:786,height:19,color:rgb(.97,.98,.97)});
  [s.name,klass(r,s.class_id),s.sent,s.pending,s.written,s.video,grade(s),delta(s),s.essay.balance,s.monitoring.balance].forEach((t,j)=>page.drawText(trim(t,w[j],9),{x:x[j],y,size:9,font,color:ink}));
  y-=20;
 }
 if(!r.rows.length)page.drawText("Nenhum aluno ativo no escopo selecionado.",{x:34,y,size:11,font,color:gray});
 doc.getPages().forEach((p,i)=>{
  p.drawLine({start:{x:28,y:40},end:{x:814,y:40},thickness:.6,color:gray});
  p.drawText("Envios e devolutivas no período selecionado; pendências e saldos são atuais. Dados de alunos ativos.",{x:28,y:25,size:8,font,color:gray});
  p.drawText("Página "+(i+1)+"/"+doc.getPageCount(),{x:750,y:25,size:8,font,color:gray});
 });
 const bytes=await doc.save();
 return new Response(new Uint8Array(bytes),{headers:{"Content-Type":"application/pdf","Content-Disposition":"attachment; filename=relatorio-institucional.pdf","Cache-Control":"private, no-store"}});
}
