export const MONITORIA_AREAS = [
 {id:"matematica",label:"Matemática",description:"Matemática e raciocínio lógico",icon:"calculator",color:"#8B5CF6",tint:"bg-violet-500/10",text:"text-violet-300",border:"border-violet-400/30"},
 {id:"humanas",label:"Humanas",description:"História, geografia, filosofia e sociologia",icon:"globe",color:"#F59E0B",tint:"bg-amber-500/10",text:"text-amber-200",border:"border-amber-400/30"},
 {id:"natureza",label:"Natureza",description:"Biologia, física e química",icon:"flask",color:"#34D399",tint:"bg-emerald-500/10",text:"text-emerald-300",border:"border-emerald-400/30"},
 {id:"portugues",label:"Português",description:"Gramática, interpretação e literatura",icon:"book",color:"#38BDF8",tint:"bg-sky-500/10",text:"text-sky-300",border:"border-sky-400/30"}
] as const;
export type MonitoriaArea=typeof MONITORIA_AREAS[number]["id"];
export function isMonitoriaArea(value:unknown):value is MonitoriaArea {
 return MONITORIA_AREAS.some(a=>a.id===value);
}
export function monitoriaAreaLabel(value:unknown){
 return MONITORIA_AREAS.find(a=>a.id===value)?.label||"Área não definida";
}
export function safeHttps(value:string|null|undefined):string|undefined {
 if(!value)return;
 try {const url=new URL(value);if(url.protocol==="https:"&&!url.username&&!url.password)return url.href;} catch {}
}
