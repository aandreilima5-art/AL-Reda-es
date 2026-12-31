export type AutoExam={id:string;title:string;question_count:number;alternatives:string;original_start:number;source_key?:string|null};
export type AutoDetail={number:number;selected:string;answer:string;result:"correct"|"wrong"|"blank"|"annulled";discipline:string;topic:string};
export type AutoGroup={discipline:string;topic:string;subtopic:string;total:number;correct:number;wrong:number;blank:number;annulled:number};
export type AutoResult={id:string;alternatives?:string;exam_title:string;question_count:number;correct_count:number;wrong_count:number;blank_count:number;annulled_count:number;groups:AutoGroup[];detail:AutoDetail[];created_at:string};
