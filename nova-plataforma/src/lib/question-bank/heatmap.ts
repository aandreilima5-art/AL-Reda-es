// Study days use the same Recife time zone on the server and in the UI.
export const QUESTION_HEATMAP_EVENT="rsa:question-activity-updated";
export type ActivityDay={day:string;question_count:number};
export const HEATMAP_GREEN="#a3f000";
export const WEEKDAYS=["Seg","Ter","Qua","Qui","Sex","Sáb","Dom"] as const;
export function recifeToday(now=new Date()){
 const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Recife",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now);
 const part=(name:string)=>parts.find(p=>p.type===name)?.value||"";
 return part("year")+"-"+part("month")+"-"+part("day");
}
export function validMonth(month:unknown):month is string{
 return typeof month==="string"&&/^\d{4}-(0[1-9]|1[0-2])$/.test(month)&&Number(month.slice(0,4))>=2000;
}
export function shiftMonth(month:string,offset:number){
 const [y,m]=month.split("-").map(Number);
 return new Date(Date.UTC(y,m-1+offset,1)).toISOString().slice(0,7);
}
export function calendarDays(month:string,rows:ActivityDay[],today:string){
 const [year,m]=month.split("-").map(Number);
 const first=new Date(Date.UTC(year,m-1,1)),numDays=new Date(Date.UTC(year,m,0)).getUTCDate();
 const offset=(first.getUTCDay()+6)%7, weeks=Math.ceil((offset+numDays)/7);
 const counts=new Map(rows.map(row=>[row.day,Math.max(0,Number(row.question_count)||0)]));
 const days=Array.from({length:numDays},(_,i)=>{
  const date=month+"-"+String(i+1).padStart(2,"0"),future=date>today;
  return {date,day:i+1,week:Math.floor((offset+i)/7),weekday:(offset+i)%7,future,count:future?0:counts.get(date)||0};
 });
 return {days,weeks,max:Math.max(0,...days.map(d=>d.count))};
}
export function activityIntensity(count:number,max:number){
 if(count<=0||max<=0)return 0;
 return Math.round(15+85*Math.min(1,count/max));
}
export function monthLabel(month:string){
 const [y,m]=month.split("-").map(Number);
 const name=new Intl.DateTimeFormat("pt-BR",{month:"short",year:"numeric",timeZone:"UTC"}).format(new Date(Date.UTC(y,m-1,1))).replace(".","");
 return name.charAt(0).toUpperCase()+name.slice(1);
}
export function dateLabel(date:string){const [y,m,d]=date.split("-");return d+"/"+m+"/"+y;}
