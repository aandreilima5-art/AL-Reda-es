"use server";
import {createHash,randomUUID} from "node:crypto";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
import {revalidatePath} from "next/cache";
import {questionClient} from "@/lib/question-bank/server";
import {csvDrafts} from "@/lib/question-bank/csv";
import {extractPdf} from "@/lib/question-bank/extract";
import {standardZipSubject,zipSubjectKey} from "@/lib/question-bank/zip-import";
import type {Draft} from "@/lib/question-bank/types";
import type {PdfDraft,ImportHistory} from "@/lib/question-bank/pdf-import";
function fail(e:unknown){return {error:e instanceof Error?e.message:"Não foi possível concluir a operação."};}
function refresh(){revalidatePath("/profissional/questoes");revalidatePath("/admin/questoes");revalidatePath("/student/questoes");revalidatePath("/admin/inteligencia-pedagogica");}
function readBase(fd:FormData){
 const source_kind=String(fd.get("source_kind")||"") as Draft["source_kind"],subject_id=String(fd.get("subject_id")||""),source_reference=String(fd.get("source_reference")||"").trim(),rights_note=String(fd.get("rights_note")||"").trim();
 if(!subject_id||!["original","licensed","authorized"].includes(source_kind)||!source_reference||(source_kind!=="original"&&!rights_note))throw new Error("Informe a disciplina, a origem e a autorização de reprodução.");
 if(fd.get("rights_confirm")!=="on")throw new Error("Confirme a autorização de uso.");
 return {source_kind,subject_id,source_reference,rights_note};
}
export async function saveQuestion(fd:FormData){
 try{
  const {s,user,catalog}=await questionClient(true);let row=JSON.parse(String(fd.get("question")||"{}")) as Draft;
  if(row.annulled)throw new Error("Questões anuladas não entram no banco.");
  if(fd.get("rights_confirm")!=="on")throw new Error("Confirme a autorização de reprodução.");
  if(!row.source_reference||!catalog.subjects.some(x=>x.id===row.subject_id))throw new Error("Confira a origem e a disciplina.");
  const file=fd.get("image");
  if(file instanceof File&&file.size){
   if(file.size>2097152)throw new Error("Envie imagem de até 2 MB.");
   const b=Buffer.from(await file.arrayBuffer());const mime=b[0]===0xff&&b[1]===0xd8&&b[2]===0xff?"image/jpeg":b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))?"image/png":b.subarray(0,4).toString()==="RIFF"&&b.subarray(8,12).toString()==="WEBP"?"image/webp":null;
   if(!mime||mime!==file.type)throw new Error("Envie um JPG, PNG ou WEBP válido.");
   const path=user.id+"/"+randomUUID()+"."+({ "image/jpeg":"jpg","image/png":"png","image/webp":"webp"}[mime]);
   const {error}=await s.storage.from("question-bank-images").upload(path,b,{contentType:mime,upsert:false});if(error)throw new Error("Não foi possível anexar a imagem.");
   row={...row,media_path:path};
  }
  // Only whitelist fields; never accept status, author, reviewer, or fingerprint.
  const payload={id:row.id,subject_id:row.subject_id,topic_id:row.topic_id,kind:row.kind,difficulty:row.difficulty,stem:row.stem,options:row.options,correct_index:row.correct_index,explanation:row.explanation,annulled:row.annulled,board:row.board,exam_name:row.exam_name,exam_year:row.exam_year,source_kind:row.source_kind,source_reference:row.source_reference,rights_note:row.rights_note,media_path:row.media_path,requires_image:row.requires_image,topic_suggestion:row.topic_suggestion,subtopic_suggestion:row.subtopic_suggestion};
  const {data,error}=await s.rpc("qb_upsert_questions",{p_rows:[payload]});if(error)throw new Error(error.message);refresh();return {saved:Number(data.saved),duplicates:Number(data.duplicates)};
 }catch(e){return fail(e);}
}
export async function previewQuestionImport(fd:FormData){
 try{
  const {s,catalog}=await questionClient(true);const base=readBase(fd);const file=fd.get("file");const mode=String(fd.get("mode"));
  if(!(file instanceof File)||!file.size)throw new Error("Selecione um arquivo.");
  if(mode==="csv"){
   if(file.size>2097152||!file.name.toLowerCase().endsWith(".csv"))throw new Error("Envie uma planilha CSV UTF-8 de até 2 MB.");
   const extracted=csvDrafts(await file.text(),catalog,base);const rows=extracted.filter(r=>!r.annulled);return {rows,warning:"Confira a classificação, as alternativas e o gabarito de cada questão. "+(extracted.length-rows.length)+" anuladas excluídas."};
  }
  if(mode!=="pdf"||file.size>3500000||!file.name.toLowerCase().endsWith(".pdf"))throw new Error("Envie um PDF de até 3,5 MB.");
  const keyFile=fd.get("answer_file");const answerFile=keyFile instanceof File&&keyFile.size?keyFile:null;
  if(answerFile&&(!answerFile.name.toLowerCase().endsWith(".pdf")||file.size+answerFile.size>3900000))throw new Error("Prova e gabarito devem ser PDFs, somando até 3,9 MB.");
  if(!process.env.OPENAI_API_KEY)throw new Error("A administração precisa configurar OPENAI_API_KEY.");
  const range=String(fd.get("range")||"").slice(0,120);
  const rawYear=String(fd.get("exam_year")||"");const exam_year=rawYear?Number(rawYear):null;
  if(exam_year!==null&&(!Number.isInteger(exam_year)||exam_year<1900||exam_year>2100))throw new Error("Ano inválido.");
  const meta={board:String(fd.get("board")||"").slice(0,140),exam_name:String(fd.get("exam_name")||"").slice(0,180),exam_year,autoSubject:fd.get("auto_subject")==="on"};
  const {data:batchId,error:startError}=await s.rpc("qb_pdf_import_begin",{p_filename:file.name,p_answer_filename:answerFile?.name||"",p_reference:base.source_reference,p_range:range});
  if(startError)throw new Error(startError.message);
  try{
   const extracted=await extractPdf(file,base,catalog,range,answerFile,meta);const rows=extracted.rows.filter(r=>!r.annulled);const result={...extracted,rows,warning:extracted.warning+" · "+(extracted.rows.length-rows.length)+" anuladas excluídas."};
   const {error}=await s.rpc("qb_pdf_import_finish",{p_id:batchId,p_rows:result.rows,p_warning:result.warning,p_failed:false});
   if(error)throw new Error(error.message);
   return {...result,batchId:String(batchId)};
  }catch(e){await s.rpc("qb_pdf_import_finish",{p_id:batchId,p_rows:[],p_warning:fail(e).error,p_failed:true});throw e;}

 }catch(e){return fail(e);}
}
export async function saveImportedQuestions(rows:Draft[],batchId?:string){
 try{const {s}=await questionClient(true);if(!Array.isArray(rows)||rows.length<1||rows.length>100)throw new Error("Lote inválido.");
 const clean=rows.filter(r=>!r.annulled).map(({id:_,image_url:__,status:___,...r})=>({...r,id:null,media_path:batchId?r.media_path:null}));
 if(!clean.length)throw new Error("Nenhuma questão válida: questões anuladas não entram no banco.");
 const {data,error}=batchId?await s.rpc("qb_pdf_import_save",{p_id:batchId,p_rows:clean}):await s.rpc("qb_upsert_questions",{p_rows:clean});
 if(error)throw new Error(error.message);refresh();return {saved:Number(data.saved),duplicates:Number(data.duplicates)};}catch(e){return fail(e);}
}
export async function getPdfImportHistory(){
 try{const {s}=await questionClient(true);const {data,error}=await s.rpc("qb_pdf_import_history");if(error)throw new Error(error.message);return {history:(data||[]) as ImportHistory[]};}catch(e){return fail(e);}
}
export async function resumePdfImport(id:string){
 try{const {s}=await questionClient(true);const {data,error}=await s.rpc("qb_pdf_import_resume",{p_id:id});if(error)throw new Error(error.message);return {rows:(data.rows as PdfDraft[]).filter(r=>!r.annulled),warning:String(data.warning||"")};}catch(e){return fail(e);}
}
export async function uploadImportImage(fd:FormData){
 try{const {s,user}=await questionClient(true);const file=fd.get("image");
 if(!(file instanceof File)||!file.size||file.size>2097152)throw new Error("Envie uma imagem de até 2 MB.");
 const b=Buffer.from(await file.arrayBuffer());
 const mime=b[0]===0xff&&b[1]===0xd8&&b[2]===0xff?"image/jpeg":b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))?"image/png":b.subarray(0,4).toString()==="RIFF"&&b.subarray(8,12).toString()==="WEBP"?"image/webp":null;
 if(!mime||mime!==file.type)throw new Error("Imagem inválida.");
 const path=user.id+"/"+randomUUID()+"."+({"image/jpeg":"jpg","image/png":"png","image/webp":"webp"}[mime]);
 const {error}=await s.storage.from("question-bank-images").upload(path,b,{contentType:mime,upsert:false});if(error)throw new Error("Não foi possível anexar a imagem.");
 const signed=await s.storage.from("question-bank-images").createSignedUrl(path,3600);
 return {path,image_url:signed.data?.signedUrl||null};
 }catch(e){return fail(e);}
}
export async function bulkApproveQuestions(ids:string[]){
 try{const {s,catalog}=await questionClient(true);if(!catalog.admin)throw new Error("Acesso administrativo necessário.");const {data,error}=await s.rpc("qb_review_bulk",{p_ids:ids});if(error)throw new Error(error.message);refresh();return {approved:Number(data.approved),blocked:data.blocked as {id:string;reason:string}[]};}catch(e){return fail(e);}
}
export async function reviewQuestion(id:string,decision:string,note:string){
 try{const {s,catalog}=await questionClient(true);if(!catalog.admin)throw new Error("Acesso administrativo necessário.");const {error}=await s.rpc("qb_review",{p_id:id,p_decision:decision,p_note:note});if(error)throw new Error(error.message);refresh();return {ok:true};}catch(e){return fail(e);}
}
export async function addQuestionTopic(fd:FormData){
 try{
  const {s,catalog}=await questionClient(true);
  const subject=String(fd.get("subject")||"");
  if(!catalog.subjects.some(x=>x.id===subject)||!(catalog.admin||catalog.topic_write_subject_ids?.includes(subject)))throw new Error("Você não pode cadastrar assuntos nesta disciplina.");
  const {data,error}=await s.rpc("qb_add_topic",{p_subject:subject,p_name:String(fd.get("name")||""),p_subtopic:String(fd.get("subtopic")||"")});
  if(error)throw new Error(error.message);
  const updated=await s.rpc("qb_catalog");
  if(updated.error)throw new Error("Classificação registrada, mas não foi possível atualizar a lista. Recarregue a página.");
  refresh();
  return {ok:true,topicId:String(data),topics:(updated.data as typeof catalog).topics.filter(t=>t.subject_id===subject)};
 }catch(e){return fail(e);}
}
export async function createQuestionExam(fd:FormData,ids:string[],studentId?:string){
 try{const {s}=await questionClient(true);const {error}=await s.rpc("qb_create_exam",{p_title:String(fd.get("title")||""),p_kind:studentId?"assignment":String(fd.get("kind")||"official"),p_ids:ids,p_board:String(fd.get("board")||""),p_year:fd.get("year")?Number(fd.get("year")):null,p_student:studentId||null,p_due:fd.get("due")||null});if(error)throw new Error(error.message);refresh();if(studentId){revalidatePath("/profissional/aluno/"+studentId);revalidatePath("/mentor");}return {ok:true};}catch(e){return fail(e);}
}
export async function searchPublishedQuestions(search:string,offset:number){
 try{const {s}=await questionClient(true);const {data,error}=await s.rpc("qb_questions_page",{p_filters:{search:search.slice(0,140)},p_offset:Math.max(0,Math.min(100000,offset))});if(error)throw new Error(error.message);return {rows:data||[]};}catch(e){return fail(e);}
}
export async function saveQuestionDiagnosticConfig(fd:FormData){
 try{const {s,catalog}=await questionClient(true);if(!catalog.admin)throw new Error("Acesso administrativo necessário.");const {error}=await s.rpc("qb_save_diagnostic_config",{p_students:Number(fd.get("students")),p_errors:Number(fd.get("errors")),p_accuracy:Number(fd.get("accuracy"))});if(error)throw new Error(error.message);refresh();return {ok:true};}catch(e){return fail(e);}
}


// Already-classified packages are processed locally in the browser, not sent to AI.
// Save small chunks using the existing authenticated question and taxonomy RPCs.
export async function saveZipQuestionChunk(rows:Draft[],rightsConfirmed:boolean,repairExisting=false){
 try{
  const {s,user,catalog}=await questionClient(true);
  if(!catalog.admin)throw new Error("Acesso administrativo necessário.");
  if(rightsConfirmed!==true||!Array.isArray(rows)||rows.length<1||rows.length>10)throw new Error("Confirme a autorização de uso e envie até 10 questões por etapa.");
  const valid=(v:unknown,max:number)=>typeof v==="string"&&!!v.trim()&&v.length<=max;
  const normalized=(v:string)=>v.normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toLowerCase();
  for(const r of rows){
   if(!r||!catalog.subjects.some(x=>x.id===r.subject_id)||r.kind!=="multiple"||!["easy","medium","hard"].includes(r.difficulty)||!valid(r.stem,16000)||!Array.isArray(r.options)||r.options.length!==5||r.options.some(x=>!valid(x,5000))||!Number.isInteger(r.correct_index)||r.correct_index===null||r.correct_index<0||r.correct_index>4||r.annulled||
    !valid(r.explanation,16000)||!valid(r.board,140)||!valid(r.exam_name,180)||!Number.isInteger(r.exam_year)||r.exam_year===null||r.exam_year<1900||r.exam_year>2100||!["licensed","authorized"].includes(r.source_kind)||!valid(r.source_reference,600)||!valid(r.rights_note,2000)||!valid(r.topic_suggestion,140)||!valid(r.subtopic_suggestion,140)||typeof r.requires_image!=="boolean"||r.requires_image!==!!r.media_path||(r.media_path!==null&&(typeof r.media_path!=="string"||!r.media_path.startsWith(user.id+"/")||!/^[-a-z0-9]+\/[-a-z0-9]+\.png$/i.test(r.media_path))))throw new Error("Questão incompleta ou imagem não autorizada. Confira o pacote.");
  }
  // Only administrators may use the service client. Match by exact stable source,
  // never by a fuzzy title or question number. Preserve IDs, status and answers.
  if(new Set(rows.map(r=>r.source_reference)).size!==rows.length)throw new Error("Referências duplicadas no lote.");
  const admin=createSupabaseAdminClient();
  const {data:existing,error:lookupError}=await admin.from("qb_questions").select("id,source_reference,subject_id,board,exam_name,exam_year,stem,options,correct_index,annulled,kind,status,media_path,requires_image,fingerprint,updated_at").in("source_reference",rows.map(r=>r.source_reference));
  if(lookupError)throw new Error("Não foi possível identificar as questões existentes: "+lookupError.message);
  const clean=[];const publish:Draft[]=[];let updated=0,skipped=0;
  const updates:{row:Draft;prior:NonNullable<typeof existing>[number]}[]=[];
  for(const r of rows){
   const matches=(existing||[]).filter(q=>q.source_reference===r.source_reference);
   if(matches.length>1)throw new Error("Referência ambígua: "+r.source_reference);
   const prior=matches[0];
   if(prior){
    if(prior.status==="archived"||prior.status==="suspended"||prior.status==="rejected"){skipped++;continue;}
    if(prior.subject_id!==r.subject_id||prior.board!==r.board||prior.exam_name!==r.exam_name||prior.exam_year!==r.exam_year||prior.kind!=="multiple"||prior.annulled||prior.correct_index!==r.correct_index||JSON.stringify(prior.options)!==JSON.stringify(r.options))throw new Error("O cadastro existente tem dados ou alternativas diferentes. Revise manualmente: "+r.source_reference);
    if(prior.stem===r.stem&&prior.media_path===r.media_path&&prior.requires_image===r.requires_image){if(prior.status==="pending")publish.push(r);skipped++;continue;}
    if(!repairExisting){skipped++;continue;}
    if(r.media_path){
     const [folder,name]=r.media_path.split("/");
     const {data:objects,error}=await admin.storage.from("question-bank-images").list(folder,{search:name,limit:10});
     if(error||!objects?.some(o=>o.name===name))throw new Error("Imagem de apoio não encontrada: "+r.source_reference);
    }
    updates.push({row:r,prior});if(prior.status==="pending")publish.push(r);continue;
   }

   let topicId=catalog.topics.find(t=>t.subject_id===r.subject_id&&normalized(t.name)===normalized(r.topic_suggestion)&&normalized(t.subtopic)===normalized(r.subtopic_suggestion))?.id;
   if(!topicId){
    const {data,error}=await s.rpc("qb_add_topic",{p_subject:r.subject_id,p_name:r.topic_suggestion,p_subtopic:r.subtopic_suggestion});
    if(error||!data)throw new Error(error?.message||"Não foi possível criar o assunto e subassunto.");
    topicId=String(data);
   }
   clean.push({id:null,subject_id:r.subject_id,topic_id:topicId,kind:"multiple",difficulty:r.difficulty,stem:r.stem,options:r.options,correct_index:r.correct_index,explanation:r.explanation,annulled:false,board:r.board,exam_name:r.exam_name,exam_year:r.exam_year,source_kind:r.source_kind,source_reference:r.source_reference,rights_note:r.rights_note,media_path:r.media_path,requires_image:r.requires_image,topic_suggestion:r.topic_suggestion,subtopic_suggestion:r.subtopic_suggestion});
  }
  // PostgreSQL's fingerprint uses JSONB array text (comma-space separators).
  // Maintain the same uniqueness key when removing transcribed diagram labels.
  for(const {row:r,prior} of updates){
   const norm=(v:string)=>v.replace(/\s+/g," ").toLowerCase();
   const fp=prior.stem===r.stem?prior.fingerprint:createHash("md5").update(norm(r.stem.trim())+":"+norm("["+r.options.map(o=>JSON.stringify(o)).join(", ")+"]")).digest("hex");
   const {data,error}=await admin.from("qb_questions").update({stem:r.stem.trim(),media_path:r.media_path,requires_image:r.requires_image,fingerprint:fp,updated_at:new Date().toISOString()}).eq("id",prior.id).eq("updated_at",prior.updated_at).select("id").maybeSingle();
   if(error||!data)throw new Error("Não foi possível atualizar "+r.source_reference+": "+(error?.message||"cadastro alterado simultaneamente; tente novamente."));
   updated++;
  }
  let saved=0,duplicates=skipped;
  if(clean.length){const {data,error}=await s.rpc("qb_upsert_questions",{p_rows:clean});if(error)throw new Error(error.message);saved=Number(data.saved);duplicates+=Number(data.duplicates);}
  const candidates=[...publish,...clean];let published=0;
  if(candidates.length){const {data,error}=await s.rpc("qb_publish_verified_zip",{p_rows:candidates});if(error)throw new Error(error.message);published=Number(data);}
  refresh();
  return {saved,duplicates,updated,published};
 }catch(e){return fail(e);}
}


// Register only recognized disciplines in the shared catalog; no arbitrary
// package-provided name or monitoring area is trusted.
export async function ensureZipSubjects(names:string[]){
 try{
  const {s,catalog}=await questionClient(true);
  if(!catalog.admin)throw new Error("Acesso administrativo necessário.");
  if(!Array.isArray(names)||names.length<1||names.length>20||names.some(n=>typeof n!=="string"||!standardZipSubject(n)))throw new Error("Disciplina fora do catálogo escolar padrão.");
  const wanted=[...new Map(names.map(n=>{const x=standardZipSubject(n)!;return [zipSubjectKey(x.name),x] as const;})).values()];
  const {data:existing,error:listError}=await s.from("private_lesson_subjects").select("id,name,is_active,monitoring_area");
  if(listError)throw new Error(listError.message);
  for(const item of wanted){
   const matches=(existing||[]).filter(x=>zipSubjectKey(x.name)===zipSubjectKey(item.name));
   if(matches.some(x=>x.is_active))continue;
   const disabled=matches[0];
   const {error}=disabled
    ?await s.from("private_lesson_subjects").update({is_active:true,...(!disabled.monitoring_area?{monitoring_area:item.area}:{})}).eq("id",disabled.id)
    :await s.from("private_lesson_subjects").insert({name:item.name,is_active:true,monitoring_area:item.area,display_order:0});
   if(error){
    // Another administrator may have registered the same discipline meanwhile.
    const check=await s.rpc("qb_catalog");
    if(check.error||!(check.data as typeof catalog)?.subjects?.some(x=>zipSubjectKey(x.name)===zipSubjectKey(item.name)))throw new Error("Não foi possível cadastrar "+item.name+": "+error.message);
   }
  }
  const {data,error}=await s.rpc("qb_catalog");
  if(error||!data)throw new Error("Não foi possível atualizar o catálogo.");
  const updated=data as typeof catalog;
  if(wanted.some(item=>!updated.subjects.some(x=>zipSubjectKey(x.name)===zipSubjectKey(item.name))))throw new Error("O cadastro não ficou disponível no banco. Confira as permissões do catálogo.");
  refresh();revalidatePath("/admin/professores/disciplinas");revalidatePath("/admin/monitores");revalidatePath("/student/aulas");revalidatePath("/monitoria-interativa");
  return {catalog:updated};
 }catch(e){return fail(e);}
}

export async function reviewQuestionReport(id:string,decision:string,note:string){
 try{const {s}=await questionClient(true);const {error}=await s.rpc("qb_report_review",{p_report:id,p_action:decision,p_note:note});if(error)throw new Error(error.message);refresh();revalidatePath("/monitoria-interativa");revalidatePath("/monitoria-interativa/inteligencia-pedagogica");return {ok:true};}catch(e){return fail(e);}
}

export async function syncOfficialZipExam(input:{prefix:string;title:string;first:number;last:number;language:"common"|"en"|"es";annulled:number[]}){
 try{
  const {catalog}=await questionClient(true);if(!catalog.admin)throw Error("Apenas a administração pode integrar provas.");
  if(!input||typeof input.prefix!=="string"||!/^[A-Z0-9-]{3,100}$/.test(input.prefix)||typeof input.title!=="string"||!input.title.trim()||input.title.length>180||!Number.isInteger(input.first)||!Number.isInteger(input.last)||input.first<1||input.last<input.first||input.last-input.first>=300||input.last>1000||!["common","en","es"].includes(input.language)||!Array.isArray(input.annulled)||input.annulled.some(n=>!Number.isInteger(n)||n<input.first||n>input.last))throw Error("Confira a identificação, o intervalo e as anulações oficiais.");
  const admin=createSupabaseAdminClient();
  const {data,error}=await admin.rpc("simulado_sync_from_qb",{p_prefix:input.prefix,p_title:input.title,p_first:input.first,p_last:input.last,p_language:input.language,p_annulled:[...new Set(input.annulled)]});
  if(error)throw Error(error.message);
  revalidatePath("/acompanhamento-monitor/provas");revalidatePath("/student/acompanhamento/conferir");revalidatePath("/student/questoes");return {id:String(data)};
 }catch(e){return fail(e);}
}
