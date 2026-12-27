import type {Filters,FilterOptionRow} from "./types";
export const filterKeys=["subject","topic_name","topic","board","exam","year","difficulty","kind"] as const;
export type FilterKey=typeof filterKeys[number];
export function parseQuestionFilters(q:Filters):Filters{
 const filters:Filters={};
 for(const key of filterKeys)if(typeof q[key]==="string"&&q[key])filters[key]=q[key].slice(0,140);
 return filters;
}
export function filterValue(row:FilterOptionRow,key:FilterKey):string{
 switch(key){
  case "subject":return row.subject_id;
  case "topic_name":return row.topic_name||"";
  case "topic":return row.subtopic?row.topic_id||"":"";
  case "board":return row.board;
  case "exam":return row.exam_name;
  case "year":return row.exam_year===null?"":String(row.exam_year);
  case "difficulty":return row.difficulty;
  case "kind":return row.kind;
 }
}
export function matchingRows(rows:FilterOptionRow[],filters:Filters,status?:string){
 return rows.filter(row=>(!status||status==="all"||status===row.status)&&filterKeys.every(key=>!filters[key]||filters[key]===filterValue(row,key)));
}
export function prefixFilters(filters:Filters,key:FilterKey):Filters{
 const out:Filters={};
 for(const k of filterKeys){if(k===key)break;if(filters[k])out[k]=filters[k];}
 return out;
}
export function validFilters(rows:FilterOptionRow[],initial:Filters,status?:string):Filters{
 const next:Filters={};
 for(const key of filterKeys){
  const value=initial[key];
  if(value&&matchingRows(rows,next,status).some(r=>filterValue(r,key)===value))next[key]=value;
 }
 return next;
}
