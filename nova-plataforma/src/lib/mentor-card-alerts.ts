export type MentorCardAlert={enrollment_id:string;overdue:number;simulado_drop:number;essay_drop:number;missed:number;essay_days:number;questions:number;admin_notes:string|null};
export function alertIndicators(a:MentorCardAlert|undefined){
 if(!a)return [];
 const rows:{text:string;level:"critical"|"warning"|"info"}[]=[];
 if(Number(a.overdue)>0)rows.push({text:a.overdue+" meta(s) em atraso",level:"critical"});
 if(Number(a.simulado_drop)>0)rows.push({text:"Regressão em simulado (últimos 30 dias)",level:"critical"});
 if(Number(a.essay_drop)>0)rows.push({text:"Queda na nota de redação (últimos 30 dias)",level:"warning"});
 if(Number(a.missed)>0)rows.push({text:a.missed+" compromisso(s) não cumprido(s) na última semana",level:"warning"});
 if(Number(a.essay_days)>=14)rows.push({text:a.essay_days+" dias sem enviar redação",level:"warning"});
 if(Number(a.questions)===0&&Number(a.essay_days)>=7)rows.push({text:"Nenhuma questão registrada nos últimos 7 dias",level:"info"});
 if(a.admin_notes?.trim())rows.push({text:"Aviso administrativo: "+a.admin_notes.trim(),level:"info"});
 return rows;
}
export function uniqueStudentCards<T extends {id:string;student_id:string;status:string;created_at:string}>(rows:T[],alerts:Map<string,MentorCardAlert>){
 const sorted=[...rows].sort((a,b)=>Number(b.status==="active")-Number(a.status==="active")||Date.parse(b.created_at)-Date.parse(a.created_at));
 const seen=new Set<string>();return sorted.filter(r=>{if(seen.has(r.student_id))return false;seen.add(r.student_id);return true;})
 .sort((a,b)=>Number(b.status==="active")-Number(a.status==="active")||alertIndicators(alerts.get(b.id)).length-alertIndicators(alerts.get(a.id)).length||Date.parse(b.created_at)-Date.parse(a.created_at));
}

// A student may have several historical/active enrollments. Aggregate only
// visible active enrollments for the portfolio card, without deleting links.
export function mergeStudentAlerts<T extends {id:string;student_id:string;status:string}>(rows:T[],alerts:Map<string,MentorCardAlert>){
 const grouped=new Map<string,MentorCardAlert>();
 for(const r of rows){const a=alerts.get(r.id);if(!a||r.status!=="active")continue;const prev=grouped.get(r.student_id);
  grouped.set(r.student_id,prev?{...prev,overdue:Number(prev.overdue)+Number(a.overdue),simulado_drop:Number(prev.simulado_drop)+Number(a.simulado_drop),essay_drop:Number(prev.essay_drop)+Number(a.essay_drop),missed:Number(prev.missed)+Number(a.missed),essay_days:Math.max(prev.essay_days,a.essay_days),questions:Math.max(prev.questions,a.questions),admin_notes:[...new Set([prev.admin_notes,a.admin_notes].filter(Boolean))].join(" · ")}:a);
 }
 return new Map(rows.flatMap(r=>{const a=grouped.get(r.student_id);return a&&r.status==="active"?[[r.id,a] as const]:[];}));
}
