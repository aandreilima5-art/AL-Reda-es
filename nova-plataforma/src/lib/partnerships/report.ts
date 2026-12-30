import "server-only";
import {getScopedClasses,getScopedStudents,requirePartner,requireAdmin,UUID,type Institution,type ClassRow} from "./server";
import {loadResults,loadCredits} from "./results";
import {reportRows,validMonth,inMonth,summarize,type Student} from "./analytics";
import type {createSupabaseAdminClient} from "@/lib/supabase/admin";
type DB=ReturnType<typeof createSupabaseAdminClient>;
async function build(db:DB,institution:Institution,classes:ClassRow[],students:Student[],month:string,classId:string){
 const ids=students.map(s=>s.user_id);
 const [{results,submissions},credits]=await Promise.all([loadResults(db,ids,false),loadCredits(db,ids)]);
 const selectedResults=results.filter(r=>inMonth(r.date,month));
 const rows=reportRows(students,results,submissions,credits.essays,credits.monitoring,month).sort((a,b)=>a.name.localeCompare(b.name,"pt-BR"));
 return {institution,classes,month,classId,rows,results:selectedResults,stats:summarize(selectedResults)};
}
export type Report=Awaited<ReturnType<typeof build>>;
export async function partnerReport(monthInput:string|null|undefined,classId:string|null|undefined){
 const ctx=await requirePartner();
 if(!ctx.active||ctx.member.role==="student")return null;
 const classes=(await getScopedClasses(ctx)).filter(c=>c.active);
 if(classId&&!classes.some(c=>c.id===classId))return null;
 const students=await getScopedStudents(ctx,classId||undefined);
 return build(ctx.db,ctx.institution,classes,students,validMonth(monthInput),classId||"");
}
export async function adminReport(institutionId:string,monthInput:string|null|undefined,classId:string|null|undefined){
 const db=await requireAdmin();
 if(!UUID.test(institutionId))return null;
 const [i,c]=await Promise.all([db.from("partner_institutions").select("*").eq("id",institutionId).single(),db.from("partner_classes").select("id,name,period,shift,active").eq("institution_id",institutionId).order("name")]);
 if(i.error||!i.data||c.error)return null;
 const classes=(c.data||[]) as ClassRow[];
 if(classId&&!classes.some(cls=>cls.id===classId))return null;
 const students:Student[]=[];
 for(let offset=0;;offset+=500){
  let q=db.from("partner_members").select("user_id,class_id,profiles!partner_members_user_id_fkey(full_name)").eq("institution_id",institutionId).eq("role","student").eq("active",true);
  if(classId)q=q.eq("class_id",classId);
  const {data,error}=await q.order("user_id").range(offset,offset+499);
  if(error)throw Error("Falha ao consultar estudantes.");
  students.push(...(data||[]).map(s=>({user_id:s.user_id,class_id:s.class_id,name:(Array.isArray(s.profiles)?s.profiles[0]:s.profiles)?.full_name||"Estudante"})));
  if(!data||data.length<500)break;
 }
 return build(db,i.data as Institution,classes,students,validMonth(monthInput),classId||"");
}
