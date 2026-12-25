import type {Catalog,Draft} from "./types";
export type PdfMeta={board:string;exam_name:string;exam_year:number|null;autoSubject:boolean};
export type PdfDraft=Draft & {source_number:string;source_page:number|null;import_key:string;answer_warning?:string};
export type ImportHistory={id:string;filename:string;answer_filename:string;source_reference:string;question_range:string;status:"processing"|"ready"|"saved"|"failed";extracted:number;saved:number;duplicates:number;warning:string;created_at:string;owned:boolean};
export type Extraction={questions: (Partial<Draft>&{source_number:string;source_page:number|null;subject_suggestion:string})[];answers:{source_number:string;answer:string}[];warning:string};
const norm=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toLowerCase().replace(/\s+/g," ");
const numberKey=(s:string)=>String(s||"").trim().replace(/^0+(?=\d)/,"");
export function mapPdfRows(parsed:Extraction,base:Pick<Draft,"subject_id"|"source_kind"|"source_reference"|"rights_note">,catalog:Catalog,meta:PdfMeta,hasKey:boolean):PdfDraft[]{
 if(!Array.isArray(parsed.questions)||!parsed.questions.length||parsed.questions.length>25)throw new Error("Nenhuma questão válida ou lote acima de 25 questões.");
 const answers=new Map<string,Set<string>>();
 for(const a of parsed.answers||[]){const k=numberKey(a.source_number);if(!k)continue;const set=answers.get(k)||new Set<string>();set.add(norm(a.answer));answers.set(k,set);}
 const counts=new Map<string,number>();for(const q of parsed.questions){const k=numberKey(q.source_number);counts.set(k,(counts.get(k)||0)+1);}
 return parsed.questions.map((x,i)=>{
  const subject=meta.autoSubject?catalog.subjects.find(s=>norm(s.name)===norm(x.subject_suggestion||"")):undefined;
  const subject_id=subject?.id||base.subject_id;
  const topic=catalog.topics.find(t=>t.subject_id===subject_id&&norm(t.name)===norm(x.topic_suggestion||"")&&norm(t.subtopic)===norm(x.subtopic_suggestion||""));
  const kind=x.kind==="true_false"||x.kind==="discursive"?x.kind:"multiple";
  const options=kind==="true_false"?["Certo","Errado"]:kind==="discursive"?[]:Array.isArray(x.options)?x.options.map(String).slice(0,6):[];
  const k=numberKey(x.source_number).slice(0,40),key=answers.get(k);let correct_index:number|null=null,annulled=false,answer_warning="";
  if(k&&counts.get(k)===1&&key?.size===1){
   const value=[...key][0];if(value==="anulada"||value==="anulado")annulled=true;
   else if(kind==="true_false")correct_index=value==="certo"||value==="c"?0:value==="errado"||value==="e"?1:null;
   else if(kind==="multiple"&&/^[a-f]$/.test(value))correct_index=value.charCodeAt(0)-97;
  }else if(!hasKey&&k&&counts.get(k)===1&&!key?.size){annulled=x.annulled===true;correct_index=typeof x.correct_index==="number"&&Number.isInteger(x.correct_index)?x.correct_index:null;}
  if(correct_index!==null&&(correct_index<0||correct_index>=options.length))correct_index=null;
  if(kind==="discursive"||annulled)correct_index=null;
  if(!annulled&&kind!=="discursive"&&correct_index===null)answer_warning="Gabarito ausente, ambíguo ou incompatível; confira no original.";
  return {...base,board:meta.board,exam_name:meta.exam_name,exam_year:meta.exam_year,source_reference:k?base.source_reference.slice(0,Math.max(0,580-k.length))+" · Questão "+k:base.source_reference,subject_id,topic_id:topic?.id||null,stem:String(x.stem||""),kind,options,correct_index,explanation:String(x.explanation||""),difficulty:["easy","medium","hard"].includes(x.difficulty||"")?x.difficulty!:"unknown",topic_suggestion:String(x.topic_suggestion||"").slice(0,140),subtopic_suggestion:String(x.subtopic_suggestion||"").slice(0,140),annulled,requires_image:!!x.requires_image,media_path:null,source_number:k,source_page:typeof x.source_page==="number"&&Number.isInteger(x.source_page)&&x.source_page>0?x.source_page:null,import_key:String(i),answer_warning};
 });
}
