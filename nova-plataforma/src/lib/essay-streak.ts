export type EssayStreak={total:number;streak:number;this_week:boolean};
export const DEFAULT_EVOLUTIONS=[1,4,10,20,40] as const;
export const STAGES=["Ovo","Filhote","Aprendiz","Evoluído","Avançado","Mestre"];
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
