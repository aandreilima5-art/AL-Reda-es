export const TIME_ZONE = "America/Recife";
const keyFormatter = new Intl.DateTimeFormat("en-CA", {timeZone: TIME_ZONE, year:"numeric", month:"2-digit", day:"2-digit"});
export function dateKey(value: Date|string = new Date()): string {
  const parts = keyFormatter.formatToParts(new Date(value));
  return ["year","month","day"].map(type=>parts.find(p=>p.type===type)?.value).join("-");
}
export function addDays(day:string, days:number) {
  const d=new Date(day+"T12:00:00Z");d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10);
}
export function weekday(day:string) {return new Date(day+"T12:00:00Z").getUTCDay();}
export function weekStart(day:string) {return addDays(day,-((weekday(day)+6)%7));}
export function monthStart(day:string) {return day.slice(0,7)+"-01";}
export function shiftMonth(month:string,shift:number) {
  const d=new Date(month.slice(0,7)+"-01T12:00:00Z");d.setUTCMonth(d.getUTCMonth()+shift);return d.toISOString().slice(0,7);
}
export function isMonth(value:unknown):value is string {
  return typeof value==="string" && /^20\d{2}-(0[1-9]|1[0-2])$/.test(value);
}
export function isDay(value:unknown):value is string {
  if(typeof value!=="string"||!/^20\d{2}-(0[1-9]|1[0-2])-([0-2]\d|3[01])$/.test(value))return false;
  const d=new Date(value+"T12:00:00Z");return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===value;
}
export function rangeDays(start:string,end:string) {
  const dates:string[]=[];for(let d=start;d<end;d=addDays(d,1)){dates.push(d);if(dates.length>=42)break;}return dates;
}
export function dayInstant(day:string,time="00:00") {return new Date(day+"T"+time.slice(0,5)+":00-03:00").toISOString();}
export function timeLabel(value:string) {return new Date(value).toLocaleTimeString("pt-BR",{timeZone:TIME_ZONE,hour:"2-digit",minute:"2-digit"});}
export function dayLabel(day:string,options:Intl.DateTimeFormatOptions={day:"numeric",month:"long",weekday:"long"}) {
  return new Date(day+"T12:00:00Z").toLocaleDateString("pt-BR",{...options,timeZone:"UTC"});
}
