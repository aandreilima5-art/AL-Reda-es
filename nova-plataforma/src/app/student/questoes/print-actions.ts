"use server";
import {questionClient} from "@/lib/question-bank/server";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
import type {PrintExam,PrintItem,PrintScope} from "@/lib/question-bank/print-types";
import type {Question} from "@/lib/question-bank/types";
type StoredQuestion=Pick<Question,"id"|"stem"|"kind"|"options"|"media_path"|"annulled"> & {status?:string;requires_image?:boolean};
type OfficialPosition={number:number;original_number?:number;answer:string};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function getPrintExam(id:string,scope:PrintScope,cardOnly=false):Promise<{data:PrintExam}|{error:string}>{
 try{
  if(!uuid.test(id)||!["exam","run","official"].includes(scope))throw Error("Identificação inválida.");
  const {s,user}=await questionClient();const {data:access,error:accessError}=await s.rpc("qb_access");
  if(accessError||access!==true)throw Error("Acesso restrito ao banco de questões.");
  const admin=createSupabaseAdminClient();let title="",sourceId:string|null=null,ids:string[]=[],snapshot:StoredQuestion[]|null=null;
  if(scope==="run"){
   const {data:run,error}=await s.rpc("qb_get_run",{p_id:id});
   if(error||!run||!Array.isArray(run.questions))throw Error("Simulado não encontrado.");
   title=String(run.title);snapshot=run.questions as StoredQuestion[];ids=snapshot.map(q=>q.id);
   const {data:meta,error:metaError}=await admin.from("qb_runs").select("exam_id").eq("id",id).eq("user_id",user.id).maybeSingle();
   if(metaError||!meta)throw Error("Simulado não encontrado.");
   if(meta.exam_id){
    const {data:linked}=await admin.from("qb_exams").select("source_simulado_id").eq("id",meta.exam_id).maybeSingle();
    sourceId=linked?.source_simulado_id||null;
   }
  }else{
   const q=admin.from("qb_exams").select("id,title,question_ids,target_student,source_simulado_id");
   const {data:exam,error}=await (scope==="exam"?q.eq("id",id):q.eq("source_simulado_id",id)).maybeSingle();
   if(error)throw Error("Não foi possível consultar a prova.");
   if(exam){
    if(exam.target_student&&exam.target_student!==user.id)throw Error("Prova não disponível para sua conta.");
    title=exam.title;ids=exam.question_ids as string[];sourceId=exam.source_simulado_id||null;
   }else if(scope==="official"&&cardOnly){sourceId=id;}
   else throw Error("Esta prova ainda não tem questões disponíveis para impressão.");
  }
  let positions:OfficialPosition[]|null=null,alternatives="ABCDE",start=1;
  if(sourceId){
   const {data:official,error}=await admin.from("simulado_exams").select("title,question_count,questions,original_start,alternatives,published").eq("id",sourceId).eq("published",true).maybeSingle();
   if(error||!official||!Array.isArray(official.questions)||official.questions.length!==official.question_count)throw Error("A versão oficial não está disponível.");
   positions=official.questions as OfficialPosition[];alternatives=official.alternatives;start=official.original_start||1;title=official.title;
   if(!cardOnly&&positions.filter(p=>p.answer!=="X").length!==ids.length)throw Error("A prova foi alterada. Procure a administração.");
  }
  if(ids.length>300||(!positions&&!ids.length))throw Error("Prova sem questões ou acima do limite de impressão.");
  const byId=new Map<string,StoredQuestion>();
  for(let i=0;i<ids.length;i+=70){
   const {data,error}=await admin.from("qb_questions").select("id,stem,kind,options,media_path,requires_image,annulled,status").in("id",ids.slice(i,i+70));
   if(error)throw Error("Não foi possível consultar as questões da prova.");
   for(const row of data||[])byId.set(row.id,row as StoredQuestion);
  }
  const snaps=new Map((snapshot||[]).map(q=>[q.id,q]));
  const items:PrintItem[]=[];const imagePaths=new Map<number,string>();let validIndex=0;
  const makeItem=(n:number,qid:string|undefined,annulled=false)=>{
   const current=qid?byId.get(qid):undefined;
   const q=qid?snaps.get(qid)||current:undefined;
   // Never return text from a question suspended or archived since a run was saved.
   const unavailable=!annulled&&(!q||!current||current.status!=="published"||current.annulled);
   const choices=q&&Array.isArray(q.options)?q.options.map(String):[...alternatives];
   if(!cardOnly&&!annulled&&!unavailable&&q){
    if(current?.requires_image&&!q.media_path)throw Error("Imagem de apoio ausente na questão "+n+".");
    if(q.media_path)imagePaths.set(n,q.media_path);
   }
   items.push({number:n,kind:q?.kind||"multiple",stem:cardOnly||annulled||unavailable?"":String(q?.stem||""),options:cardOnly?(q?.kind==="discursive"?[]:choices.map((_,i)=>String.fromCharCode(65+i))):annulled||unavailable?[]:choices,image_url:null,annulled,unavailable:cardOnly&&!ids.length?false:unavailable});
  };
  if(positions){
   for(const [i,p] of positions.entries()){
    const n=p.original_number??start+i;
    if(p.answer==="X"){makeItem(n,undefined,true);continue;}
    makeItem(n,ids[validIndex++]);
   }
  }else for(const [i,qid] of ids.entries())makeItem(i+1,qid);
  if(!cardOnly){
   for(let i=0;i<items.length;i+=8){
    await Promise.all(items.slice(i,i+8).map(async item=>{
     const path=imagePaths.get(item.number);if(!path)return;
     const {data,error}=await admin.storage.from("question-bank-images").createSignedUrl(path,900);
     if(error||!data?.signedUrl)throw Error("Não foi possível preparar a imagem da questão "+item.number+".");
     item.image_url=data.signedUrl;
    }));
   }
  }
  return {data:{title,items,official:!!positions}};
 }catch(e){return {error:e instanceof Error?e.message:"Não foi possível preparar o PDF."};}
}
