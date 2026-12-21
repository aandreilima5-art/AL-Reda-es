export type SimuladoQuestion = { number:number; discipline:string; topic:string; subtopic:string; answer:string };
export type SimuladoExam = { id:string; title:string; question_count:number; alternatives:string; questions:SimuladoQuestion[]; published:boolean };
export type DiagnosticGroup = { discipline:string; topic:string; subtopic:string; total:number; correct:number; wrong:number; blank:number; annulled:number };
export type SimuladoDiagnostic = { booking_id:string; exam_id:string; exam_title:string; question_count:number; correct_count:number; wrong_count:number; blank_count:number; annulled_count:number; groups:DiagnosticGroup[]; answers:string[]; notes:string; updated_at:string };
export function percent(correct:number,total:number) { return total>0 ? Math.round(1000*correct/total)/10 : null; }
