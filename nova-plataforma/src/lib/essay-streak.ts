export type EssayStreak={total:number;streak:number;this_week:boolean};
export const DEFAULT_EVOLUTIONS=[1,4,10,20,40] as const;
export const STAGES=["Ovo","Iniciante","Argumentador","Redator","Revisor","Mestre"];
export function evolutionThresholds(value:unknown):number[]{
 if(Array.isArray(value)&&value.length===5&&value.every((n,i)=>Number.isInteger(n)&&n>0&&n<=10000&&(i===0||n>value[i-1])))return [...value];
 return [...DEFAULT_EVOLUTIONS];
}
export function essayEvolution(total:number,thresholds:unknown){
 const levels=evolutionThresholds(thresholds),n=Math.max(0,Math.trunc(total||0));
 const index=levels.filter(t=>n>=t).length;
 const lower=index?levels[index-1]:0,upper=levels[index];
 return {index,name:STAGES[index],next:upper||null,remaining:upper?upper-n:0,progress:upper?Math.round((n-lower)/(upper-lower)*100):100};
}

export const DEFAULT_AURA_THRESHOLDS=[2,4,8,12,20] as const;
export const DEFAULT_AURA_COLORS=["#30d86f","#35a9ff","#b477ff","#f7c84c","#ff814c"] as const;
export const AURA_NAMES=["Natural","Verde","Azul","Violeta","Dourada","Máxima"];
export function auraThresholds(value:unknown):number[]{
 if(Array.isArray(value)&&value.length===5&&value.every((n,i)=>Number.isSafeInteger(n)&&n>0&&n<=520&&(i===0||n>value[i-1])))return [...value];
 return [...DEFAULT_AURA_THRESHOLDS];
}
export function auraColors(value:unknown):string[]{
 if(Array.isArray(value)&&value.length===5&&value.every(n=>typeof n==="string"&&/^#[0-9a-f]{6}$/i.test(n)))return [...value];
 return [...DEFAULT_AURA_COLORS];
}
export function essayAura(streak:number,thresholds:unknown,colors:unknown){
 const index=auraThresholds(thresholds).filter(n=>streak>=n).length;
 return {index,name:AURA_NAMES[index],color:index?auraColors(colors)[index-1]:null};
}
