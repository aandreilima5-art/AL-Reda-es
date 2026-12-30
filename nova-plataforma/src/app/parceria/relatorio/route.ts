import {requirePartner,getScopedStudents,getScopedClasses} from "@/lib/partnerships/server";
import {loadResults} from "@/lib/partnerships/results";
const csv=(value:unknown)=>'"'+String(value??"").replace(/^[\s]*[=+@-]/,"'$&").replaceAll('"','""')+'"';
export async function GET(){
 const ctx=await requirePartner();if(!ctx.active||ctx.member.role==="student")return new Response("Acesso negado",{status:403});
 const students=await getScopedStudents(ctx);const classes=await getScopedClasses(ctx);const {results}=await loadResults(ctx.db,students.map(s=>s.user_id),false);
 const byId=new Map(students.map(s=>[s.user_id,s]));
 const lines=[["Aluno","Turma","Redação","Modalidade","Data da devolutiva","Nota","Nota máxima"],...results.map(r=>[byId.get(r.student_id)?.name,classes.find(c=>c.id===byId.get(r.student_id)?.class_id)?.name,r.title,r.type==="video"?"Vídeo":"Escrita",r.date.slice(0,10),r.score,r.maximum])].map(r=>r.map(csv).join(";")).join("\r\n");
 return new Response("\uFEFF"+lines,{headers:{"Content-Type":"text/csv; charset=utf-8","Content-Disposition":"attachment; filename=desempenho-institucional.csv","Cache-Control":"private, no-store"}});
}
