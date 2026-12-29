import type {DiagnosticGroup,SimuladoQuestion} from "../components/simulado/types";
export type Attempt={id:string;exam_id:string;exam_title:string;date:string;source:"cartão"|"atendimento";question_count:number;correct_count:number;annulled_count:number;groups:DiagnosticGroup[]};
type Count={discipline:string;topic:string;subtopic:string;total:number;correct:number;wrong:number;blank:number};
export type EvolutionRow={key:string;current:Count;previous:Count|null;reference:Attempt|null;status:string;delta:number|null;small:boolean};
export const normalize=(s:string)=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim().replace(/\s+/g," ");
export function groupsFromAnswers(questions:SimuladoQuestion[],answers:string[]):DiagnosticGroup[]{
 const map=new Map<string,DiagnosticGroup>();
 questions.forEach((q,i)=>{
  const a=answers[i];
  if(q.answer!=="X"&&(!a||a==="?"))return;
  const key=JSON.stringify([q.discipline,q.topic,q.subtopic||""]);
  const g=map.get(key)||{discipline:q.discipline,topic:q.topic,subtopic:q.subtopic||"",total:0,correct:0,wrong:0,blank:0,annulled:0};
  g.total++;if(q.answer==="X")g.annulled++;else if(a===q.answer)g.correct++;else if(a==="-")g.blank++;else g.wrong++;
  map.set(key,g);
 });
 return [...map.values()];
}
function byLevel(groups:DiagnosticGroup[],level:"discipline"|"topic"|"subtopic"){
 const map=new Map<string,Count>();
 for(const g of groups||[]){
  const valid=g.total-g.annulled;
  if(valid<=0||!g.discipline?.trim()||(level!=="discipline"&&!g.topic?.trim())||(level==="subtopic"&&!g.subtopic?.trim()))continue;
  const parts=[normalize(g.discipline)];if(level!=="discipline")parts.push(normalize(g.topic));if(level==="subtopic")parts.push(normalize(g.subtopic));
  const key=JSON.stringify(parts);
  const r=map.get(key)||{discipline:g.discipline,topic:level==="discipline"?"":g.topic,subtopic:level==="subtopic"?g.subtopic:"",total:0,correct:0,wrong:0,blank:0};
  r.total+=valid;r.correct+=g.correct;r.wrong+=g.wrong;r.blank+=g.blank;map.set(key,r);
 }
 return map;
}
export function evolution(current:DiagnosticGroup[],history:Attempt[],level:"discipline"|"topic"|"subtopic"="topic"){
 const now=byLevel(current,level);
 const maps=history.map(a=>({attempt:a,groups:byLevel(a.groups,level)}));
 const rows:EvolutionRow[]=[...now].map(([key,c])=>{
  const match=maps.find(m=>m.groups.has(key));
  const p=match?.groups.get(key)||null;
  const delta=p?Math.round((c.correct/c.total-p.correct/p.total)*1000)/10:null;
  let status="Sem histórico";
  if(!p)status=c.wrong||c.blank?"Dificuldade sem comparação":"Acerto sem comparação";
  else if(c.correct===c.total&&p.correct===p.total)status="Manteve os acertos";
  else if(c.correct===c.total)status="Recuperou acertos";
  else if(p.correct===p.total)status="Voltou a errar / deixar em branco";
  else if(delta!==null&&delta>0)status="Melhorou, ainda há dificuldade";
  else if(delta!==null&&delta<0)status="Dificuldade recorrente · piora";
  else status="Dificuldade recorrente";
  return {key,current:c,previous:p,reference:match?.attempt||null,status,delta,small:c.total<3||(p!==null&&p.total<3)};
 });
 const priority=(r:EvolutionRow)=>r.current.correct===r.current.total?3:!r.previous?2:r.delta!==null&&r.delta<0?0:1;
 rows.sort((a,b)=>priority(a)-priority(b)||(b.current.wrong+b.current.blank)-(a.current.wrong+a.current.blank)||a.current.topic.localeCompare(b.current.topic,"pt-BR"));
 const absent=[...(maps[0]?.groups||new Map<string,Count>())].filter(([k])=>!now.has(k)).map(([,g])=>g);
 return {rows,absent};
}
