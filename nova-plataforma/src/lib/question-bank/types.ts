export type Subject={id:string;name:string;monitoring_area?:string|null};
export type Topic={id:string;subject_id:string;name:string;subtopic:string};
export type Catalog={subjects:Subject[];topics:Topic[];staff:boolean;admin:boolean;topic_write_subject_ids?:string[]};
export type Kind="multiple"|"true_false"|"discursive";
export type Difficulty="unknown"|"easy"|"medium"|"hard";
export type Question={
 id:string;stem:string;kind:Kind;options:string[];difficulty:Difficulty;subject_id:string;topic_id:string|null;subject_name?:string;topic_name?:string|null;subtopic?:string|null;annulled:boolean;media_path:string|null;image_url?:string|null;board:string;exam_name:string;exam_year:number|null;source_reference:string;favorite?:boolean;last_outcome?:string|null;
};
export type Draft=Omit<Question,"id"> & {id?:string;correct_index:number|null;explanation:string;source_kind:"original"|"licensed"|"authorized";rights_note:string;requires_image:boolean;topic_suggestion:string;subtopic_suggestion:string;status?:string;review_note?:string;created_at?:string;author_id?:string|null};
export type Feedback={outcome:string;correct_index:number|null;explanation:string};
export type AnswerResult=Feedback & {id:string;response:string};
export type Result={correct:number;wrong:number;blank:number;discursive:number;annulled:number;answers:AnswerResult[]};
export type Exam={id:string;title:string;kind:"previous"|"official"|"assignment";board:string;exam_year:number|null;due_day:string|null;question_count:number;completed_at:string|null};
export type Run={id:string;title:string;status:"open"|"finished";questions:Question[];result:Result|null};
export type RunSummary={id:string;title:string;status:"open"|"finished";created_at:string;finished_at:string|null;question_count:number;result:Omit<Result,"answers">|null};
export type Group={subject:string;topic:string|null;subtopic:string|null;difficulty:Difficulty;attempted:number;correct:number;wrong:number;students?:number};
export type Stats={total:number;correct:number;wrong:number;favorites:number;groups:Group[];runs:RunSummary[]};
export type Filters={subject?:string;topic?:string;topic_name?:string;difficulty?:string;board?:string;exam?:string;year?:string;search?:string;kind?:string;mode?:string};
export const difficulties:Record<Difficulty,string>={unknown:"A classificar",easy:"Fácil",medium:"Média",hard:"Difícil"};
export const kinds:Record<Kind,string>={multiple:"Múltipla escolha",true_false:"Certo ou errado",discursive:"Discursiva"};
export const outcomes:Record<string,string>={correct:"Acertou",wrong:"Errou",blank:"Em branco",discursive:"Revisão discursiva",annulled:"Anulada"};
export const letter=(index:number)=>String.fromCharCode(65+index);
export function answerLabel(q:Question,index:number|null){return index===null?"Não informado":q.kind==="true_false"?q.options[index]||"—":letter(index);}
export const panel="rsa-work-panel rounded-2xl border border-[var(--rsa-line)] p-4 sm:p-5";
export const field="block w-full rounded-lg border border-[var(--rsa-line)] px-3 py-2.5 text-sm";
export const action="rsa-action rounded-lg px-4 py-2.5 text-sm font-semibold disabled:opacity-50";
export const secondary="rounded-lg border border-[var(--rsa-line)] px-4 py-2.5 text-sm font-medium hover:bg-[var(--rsa-accent-soft)] disabled:opacity-50";

export type DiagnosticConfig={min_students:number;min_errors:number;max_accuracy:number};
export type Diagnostic={question_id:string;subject_id:string;subject:string;topic:string|null;subtopic:string|null;stem:string;difficulty:Difficulty;students:number;correct:number;wrong:number;accuracy:number|null;direction:"collective"|"individual"|"insufficient"|"good"|"unanswered"};
export type GuidanceStudent={id:string;name:string|null};


export type FilterOptionRow={subject_id:string;subject_name:string;topic_id:string|null;topic_name:string|null;subtopic:string|null;board:string;exam_name:string;exam_year:number|null;difficulty:Difficulty;kind:Kind;status:string;question_count:number};
