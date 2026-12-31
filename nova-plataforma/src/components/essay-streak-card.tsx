import Link from "next/link";
import {getPublicDesign} from "@/lib/platform-design-server";
import {assetUrl} from "@/lib/platform-design";
import {essayEvolution,type EssayStreak} from "@/lib/essay-streak";

export default async function EssayStreakCard({data,linked=false}:{data:EssayStreak|null;linked?:boolean}){
 if(!data)return null;
 const {design}=await getPublicDesign(),config=design.redacao;
 const stage=essayEvolution(data.total,config.essay_evolution_thresholds);
 const custom=assetUrl(config.essay_mascot_images?.[stage.index]);
 const card=<div className="flex items-center gap-3 rounded-2xl border border-[var(--rsa-line)] bg-[var(--rsa-surface)] p-3.5 sm:gap-5 sm:p-4">
  <div className="grid size-24 shrink-0 place-items-center overflow-hidden rounded-xl bg-[#e5f3e7] sm:size-28" role="img" aria-label={"Monstrinho "+stage.name}>
   {custom?<img src={custom} alt="" className="size-full object-contain"/>:<span className="block size-full" style={{backgroundImage:"url('/mascot-evolution.webp')",backgroundSize:"300% 200%",backgroundPosition:(stage.index%3*50)+"% "+(stage.index<3?"0%":"100%"),backgroundRepeat:"no-repeat"}}/>}
  </div>
  <div className="min-w-0 flex-1"><p className="text-xs font-semibold text-[var(--rsa-muted)]">Ofensiva de redação</p><h2 className="mt-0.5 text-lg font-bold text-[var(--rsa-text)]">{stage.name}</h2>
   <p className="mt-1 text-xs text-[var(--rsa-muted)]"><strong className="text-[var(--rsa-text)]">{data.total}</strong> redações válidas · <strong className="text-[var(--rsa-text)]">{data.streak}</strong> {data.streak===1?"semana":"semanas"} de ofensiva</p>
   <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--rsa-line)]" role="progressbar" aria-valuenow={stage.progress} aria-valuemin={0} aria-valuemax={100} aria-label="Progresso para próxima evolução"><div className="h-full rounded-full bg-[#32c66d]" style={{width:stage.progress+"%"}}/></div>
   <p className="mt-1 text-xs text-[var(--rsa-muted)]">{stage.next?stage.remaining+" redação(ões) para evoluir":"Evolução máxima alcançada!"} · {data.this_week?"Meta da semana cumprida":"Envie uma redação nesta semana"}</p>
  </div>
 </div>;
 return linked?<Link href="/student/redacoes" className="block" aria-label="Ver ofensiva e enviar redação">{card}</Link>:card;
}
